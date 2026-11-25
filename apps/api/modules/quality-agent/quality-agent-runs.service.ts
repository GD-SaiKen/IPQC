import { randomUUID } from 'node:crypto'

import { HttpException, Inject, Injectable } from '@nestjs/common'

import { apiError } from '../../common/api-error'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import {
  AGENT_RUN_LIMITS,
  type AgentRunEvent,
  type CreateAgentRunInput,
} from './quality-agent-contracts'
import { contextWorkshopLabel, resolveAgentRunFilters } from './quality-agent-context'
import { createQualityAgentTools } from './quality-agent-tools'
import { QualityAgentQueryService } from './quality-agent-query.service'
import { QualityAgentRuntimeService } from './quality-agent-runtime.service'

type RunStatus = 'pending' | 'running' | 'completed' | 'failed'

type RunRecord = {
  id: string
  userId: string
  input: CreateAgentRunInput
  status: RunStatus
  events: AgentRunEvent[]
  nextEventId: number
  createdAt: number
  startedAt?: number
  disposeAt: number
  executePromise?: Promise<void>
  waiters: Array<() => void>
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason ?? new Error('aborted'))
      },
      { once: true },
    )
  })
}

@Injectable()
export class QualityAgentRunsService {
  private readonly runs = new Map<string, RunRecord>()

  @Inject(QualityAgentRuntimeService)
  private readonly runtime!: QualityAgentRuntimeService

  @Inject(QualityAgentQueryService)
  private readonly query!: QualityAgentQueryService

  @Inject(AgentWritePreviewsService)
  private readonly previews!: AgentWritePreviewsService

  createRun(userId: string, input: CreateAgentRunInput): { id: string } {
    this.runtime.assertAvailable()
    const active = [...this.runs.values()].find(
      (run) =>
        run.userId === userId &&
        (run.status === 'pending' || run.status === 'running') &&
        run.disposeAt > Date.now(),
    )
    if (active) {
      throw apiError(409, '当前已有进行中的助手会话，请稍后再试')
    }

    const id = randomUUID()
    const now = Date.now()
    this.runs.set(id, {
      id,
      userId,
      input,
      status: 'pending',
      events: [],
      nextEventId: 1,
      createdAt: now,
      disposeAt: now + AGENT_RUN_LIMITS.unsubscribedTtlMs,
      waiters: [],
    })
  this.gc()
    return { id }
  }

  getRunForUser(userId: string, id: string): RunRecord {
    const run = this.runs.get(id)
    if (!run) {
      throw apiError(404, '助手会话不存在或已过期')
    }
    if (run.userId !== userId) {
      throw apiError(403, '无权访问此助手会话')
    }
    if (run.disposeAt <= Date.now() && run.status !== 'running') {
      throw apiError(404, '助手会话不存在或已过期')
    }
    return run
  }

  private pushEvent(run: RunRecord, event: Omit<AgentRunEvent, 'id'>) {
    const full = { ...event, id: run.nextEventId++ } as AgentRunEvent
    run.events.push(full)
    for (const wake of run.waiters.splice(0)) {
      wake()
    }
  }

  private ensureStarted(run: RunRecord): void {
    if (run.executePromise) {
      return
    }
    run.startedAt = Date.now()
    run.status = 'running'
    run.disposeAt = run.startedAt + AGENT_RUN_LIMITS.maxRunMs
    run.executePromise = this.executeRun(run).finally(() => {
      run.disposeAt = Date.now() + AGENT_RUN_LIMITS.finishedRetentionMs
      this.gc()
    })
  }

  private buildInstructions(input: CreateAgentRunInput): string {
    const filters = resolveAgentRunFilters(input.context)
    const workshop = contextWorkshopLabel(input.context.workshopKey)
    const range = filters ? `${filters.startDate} 至 ${filters.endDate}` : '（待用户补充日期范围）'
    return [
      '你是 IPQC 质量助手，仅处理首件巡检（fa）台账。',
      '查数、分析、生成填写预览必须调用工具；不得编造台账数据，不得声称已写入台账。',
      '用户口头“确认”不能代替预览按钮；写入仅能由 prepare-fa-action 生成预览。',
      `当前页面：${input.context.routeName}，车间：${workshop}，默认日期：${range}。`,
      input.context.referencedRowId ? `用户引用记录：${input.context.referencedRowId}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  }

  private async executeRun(run: RunRecord): Promise<void> {
    const defaultFilters = resolveAgentRunFilters(run.input.context)
    const emit = (event: Omit<AgentRunEvent, 'id'>) => this.pushEvent(run, event)
    const tools = createQualityAgentTools({
      userId: run.userId,
      context: run.input.context,
      emit,
      query: this.query,
      previews: this.previews,
      defaultFilters,
    })

    try {
      const historyText = (run.input.history ?? [])
        .slice(-10)
        .map((item) => `${item.role === 'user' ? '用户' : '助手'}：${item.content}`)
        .join('\n')
      const prompt = [historyText, `用户：${run.input.message.trim()}`].filter(Boolean).join('\n\n')

      const stream = await this.runtime.streamRun(
        { message: prompt },
        { tools, instructions: this.buildInstructions(run.input) },
      )

      const deadline = run.startedAt! + AGENT_RUN_LIMITS.maxRunMs
      for await (const chunk of stream.textStream) {
        if (Date.now() > deadline) {
          throw apiError(500, '助手执行超时')
        }
        emit({ type: 'textDelta', data: { text: chunk } })
      }
      run.status = 'completed'
      emit({ type: 'completed', data: { id: run.id } })
    } catch (error) {
      run.status = 'failed'
      let message = '助手执行失败'
      if (error instanceof HttpException) {
        const body = error.getResponse()
        if (typeof body === 'object' && body && 'message' in body) {
          message = String((body as { message: string }).message)
        }
      } else if (error instanceof Error) {
        message = error.message
        if (/finish reason/i.test(message)) {
          message =
            '大模型流式响应不完整，请确认 IPQC_AGENT_BASE_URL 指向 OpenAI 兼容的 /v1 接口（例如 https://网关域名/v1）'
        }
      }
      emit({ type: 'runFailed', data: { code: 500, message } })
    }
  }

  async *subscribe(userId: string, id: string, signal?: AbortSignal): AsyncIterable<AgentRunEvent> {
    const run = this.getRunForUser(userId, id)
    this.ensureStarted(run)
    run.disposeAt = Math.max(run.disposeAt, Date.now() + AGENT_RUN_LIMITS.finishedRetentionMs)

    let cursor = 0
    let lastHeartbeat = Date.now()

    while (!signal?.aborted) {
      while (cursor < run.events.length) {
        yield run.events[cursor++]!
      }
      if (run.status === 'completed' || run.status === 'failed') {
        break
      }
      if (Date.now() > run.disposeAt) {
        break
      }
      if (Date.now() - lastHeartbeat >= AGENT_RUN_LIMITS.sseHeartbeatMs) {
        lastHeartbeat = Date.now()
        yield { id: -1, type: 'heartbeat', data: { ok: true } }
      }
      await new Promise<void>((resolve) => {
        run.waiters.push(resolve)
        void delay(1_000, signal).then(resolve).catch(() => resolve())
      })
    }
  }

  private gc(): void {
    const now = Date.now()
    for (const [id, run] of this.runs.entries()) {
      if (run.disposeAt <= now && run.status !== 'running') {
        this.runs.delete(id)
      }
    }
  }
}