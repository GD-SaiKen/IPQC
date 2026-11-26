import { once, EventEmitter } from 'node:events'
import { HttpException, Injectable, Logger } from '@nestjs/common'

import { apiError } from '../../common/api-error'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import { AGENT_RUN_LIMITS, type AgentEventInput, type AgentRunContext, type AgentRunEvent, type CreateAgentRunInput } from './quality-agent-contracts'
import { contextWorkshopLabel, resolveAgentRunFilters } from './quality-agent-context'
import { QualityAgentQueryService } from './quality-agent-query.service'
import { streamQualityAgentReply } from './quality-agent-reply'
import { QualityAgentRunPersistenceService } from './quality-agent-run-persistence.service'
import { QualityAgentRuntimeService } from './quality-agent-runtime.service'
import { createQualityAgentTools } from './quality-agent-tools'

@Injectable()
export class QualityAgentRunsService {
  private readonly logger = new Logger(QualityAgentRunsService.name)
  private readonly changes = new Map<string, { emitter: EventEmitter; version: number }>()

  constructor(
    private readonly runtime: QualityAgentRuntimeService,
    private readonly query: QualityAgentQueryService,
    private readonly previews: AgentWritePreviewsService,
    private readonly persistence: QualityAgentRunPersistenceService,
  ) {}

  async createRun(userId: string, request: CreateAgentRunInput): Promise<{ id: string }> {
    const message = request.message.trim()
    if (!message) throw apiError(400, '消息不能为空')
    this.runtime.assertAvailable()
    const run = await this.persistence.beginRun(userId, { ...request, message })
    if (run.created) {
      this.changes.set(run.id, { emitter: new EventEmitter().setMaxListeners(0), version: 0 })
      void this.executeRun(run).catch(() => this.logger.error('助手执行结果保存失败')).finally(() => {
        this.changes.get(run.id)?.emitter.emit('change')
        this.changes.delete(run.id)
      })
    }
    return { id: run.id }
  }

  getRunForUser(userId: string, id: string) {
    return this.persistence.getAccessibleRun(userId, id)
  }

  private instructions(context: AgentRunContext): string {
    const filters = resolveAgentRunFilters(context)
    return [
      '你是 IPQC 质量助手，仅处理首件巡检（fa）台账。',
      '查数、分析、生成填写预览必须调用工具；不得编造台账数据，不得声称已写入台账。',
      '用户口头“确认”不能代替预览按钮。',
      '先执行需要的工具，再简短给出结论。查明细时优先查第一页，界面已展示明细卡片和台账入口，无需反复查同条件或逐条复述；只有用户明确要求时才追加分析。',
      '先回答用户的具体问题。引用 NG 率时写出 NG 数和统计分母。',
      '当前页面：' + context.routeName + '，车间：' + contextWorkshopLabel(context.workshopKey)
        + '，默认日期：' + (filters ? filters.startDate + ' 至 ' + filters.endDate : '（待用户补充日期范围）'),
      context.referencedRowId ? '用户引用记录：' + context.referencedRowId : '',
    ].filter(Boolean).join('\n')
  }

  private async executeRun(run: {
    id: string
    userId: string
    message: string
    context: AgentRunContext
    history: string[]
    deadlineAt: Date
  }) {
    const signal = AbortSignal.timeout(Math.max(0, run.deadlineAt.getTime() - Date.now()))
    const changes = this.changes.get(run.id)!
    let queue = Promise.resolve()
    let accepting = true
    const persist = async (event: AgentEventInput) => {
      await this.persistence.appendEvent(run.id, event)
      changes.version++
      changes.emitter.emit('change')
    }
    const enqueue = (event: Parameters<typeof persist>[0]) => {
      if (!accepting) return
      queue = queue.then(() => persist(event))
      void queue.catch(() => {})
    }
    const tools = createQualityAgentTools({
      userId: run.userId,
      context: run.context,
      query: this.query,
      previews: this.previews,
      defaultFilters: resolveAgentRunFilters(run.context),
      emit: enqueue,
    })
    const generate = async () => {
      const prompt = [...run.history, '用户：' + run.message].join('\n\n')
      const stream = await this.runtime.streamRun({ message: prompt }, { tools, instructions: this.instructions(run.context), abortSignal: signal })
      await streamQualityAgentReply(stream.fullStream, async (event) => {
        signal.throwIfAborted()
        enqueue(event)
        await queue
      })
      signal.throwIfAborted()
      if (stream.error || stream.status === 'failed') {
        throw apiError(500, '模型回复未完成，请稍后重试')
      }
    }

    let onTimeout: () => void = () => {}
    try {
      await Promise.race([generate(), new Promise<never>((_, reject) => {
        onTimeout = () => reject(apiError(500, '助手执行超时'))
        if (signal.aborted) onTimeout()
        else signal.addEventListener('abort', onTimeout, { once: true })
      })])
      accepting = false
      await queue
      await persist({ type: 'completed', data: { id: run.id } })
    } catch (error) {
      accepting = false
      await queue.catch(() => {})
      const response = error instanceof HttpException ? error.getResponse() : null
      const message = signal.aborted ? '助手执行超时'
        : response && typeof response === 'object' && 'message' in response
          ? String(response.message)
          : '助手执行失败，请稍后重试'
      await persist({ type: 'runFailed', data: { code: 500, message } })
    } finally {
      signal.removeEventListener('abort', onTimeout)
    }
  }

  async *subscribe(userId: string, id: string, afterEventId: number, signal: AbortSignal): AsyncIterable<AgentRunEvent> {
    let cursor = afterEventId
    while (!signal.aborted) {
      const changes = this.changes.get(id)
      const version = changes?.version
      const run = await this.getRunForUser(userId, id)
      const events = await this.persistence.events(id, cursor)
      for (const event of events) {
        if (signal.aborted) return
        cursor = event.id
        yield event
        if (event.type === 'completed' || event.type === 'runFailed') return
      }
      if (events.length === 100) continue
      if (run.status !== 'running') return
      if (changes?.version !== version) continue

      const heartbeat = AbortSignal.timeout(changes ? AGENT_RUN_LIMITS.sseHeartbeatMs : 500)
      try {
        await once(changes?.emitter ?? new EventEmitter(), 'change', { signal: AbortSignal.any([signal, heartbeat]) })
      } catch {
        if (signal.aborted) return
        if (changes) yield { id: -1, type: 'heartbeat', data: { ok: true } }
      }
    }
  }
}
