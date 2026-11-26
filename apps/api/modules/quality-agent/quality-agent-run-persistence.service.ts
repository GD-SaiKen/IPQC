import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiError } from '../../common/api-error'
import { PrismaService } from '../../common/prisma/prisma.service'
import { snapshotRun } from './quality-agent-conversation-contracts'
import { AGENT_RUN_LIMITS, type AgentEventInput, type AgentRunContext, type AgentRunEvent, type CreateAgentRunInput, type FaFilters } from './quality-agent-contracts'

@Injectable()
export class QualityAgentRunPersistenceService {
  private readonly startedAt = new Date()

  constructor(private readonly prisma: PrismaService) {}

  async beginRun(userId: string, input: CreateAgentRunInput) {
    await this.reconcileInterrupted(userId)
    const requestKey = { userId, clientRequestId: input.clientRequestId }
    const findExisting = () => this.prisma.agentConversationRun.findUnique({ where: { userId_clientRequestId: requestKey } })
    const matchExisting = (existing: { id: string; conversationId: string; message: string }) => {
      if (existing.conversationId !== input.conversationId || existing.message !== input.message) {
        throw apiError(409, '此发送标识已用于其他消息')
      }
      return { id: existing.id, created: false as const }
    }

    const existing = await findExisting()
    if (existing) return matchExisting(existing)
    try {
      return await this.prisma.$transaction(async (tx) => {
        const conversation = await tx.agentConversation.findUnique({ where: { id: input.conversationId } })
        if (!conversation) throw apiError(404, '对话不存在')
        if (conversation.userId !== userId) throw apiError(403, '无权访问此对话')

        const prior = await tx.agentConversationRun.findMany({
          where: { conversationId: conversation.id }, take: 10,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { events: { orderBy: { id: 'asc' } } },
        })
        const history = prior.reverse().flatMap((run) => [
          `用户：${run.message}`,
          ...snapshotRun(run, new Map()).messages.flatMap(({ type, data }) => (
            type === 'textDelta' ? [`助手：${(data as { text: string }).text}`] : []
          )),
        ]).slice(-10)
        const createdAt = new Date()
        const run = await tx.agentConversationRun.create({
          data: { ...requestKey, conversationId: conversation.id, message: input.message, createdAt,
            deadlineAt: new Date(createdAt.getTime() + AGENT_RUN_LIMITS.maxRunMs) },
        })
        await tx.agentConversation.update({ where: { id: conversation.id }, data: {
          updatedAt: createdAt,
          ...(prior.length === 0 ? { title: Array.from(input.message.replace(/\s+/g, ' ')).slice(0, 48).join('') } : {}),
        } })
        const context: AgentRunContext = {
          ...input.context,
          referencedRowId: conversation.referencedRowId ?? undefined,
          previousFilters: (conversation.previousFilters as FaFilters | null) ?? undefined,
        }
        return { ...run, created: true as const, context, history }
      })
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
      const duplicate = await findExisting()
      if (duplicate) return matchExisting(duplicate)
      throw apiError(409, '当前已有进行中的助手回复，请等待完成')
    }
  }

  async getAccessibleRun(userId: string, id: string) {
    await this.reconcileInterrupted(userId)
    const run = await this.prisma.agentConversationRun.findUnique({ where: { id } })
    if (!run) throw apiError(404, '助手执行不存在')
    if (run.userId !== userId) throw apiError(403, '无权访问此助手执行')
    return run
  }

  async reconcileInterrupted(userId: string) {
    const orphan = await this.prisma.agentConversationRun.findFirst({
      where: { userId, status: 'running', OR: [
        { createdAt: { lt: this.startedAt } },
        { deadlineAt: { lt: new Date(Date.now() - 5000) } },
      ] },
      select: { id: true, createdAt: true },
    })
    if (orphan) {
      const message = orphan.createdAt < this.startedAt ? '助手服务已重启，回复未完成' : '助手执行超时'
      await this.appendEvent(orphan.id, { type: 'runFailed', data: { code: 500, message } })
    }
  }

  async appendEvent(runId: string, event: AgentEventInput): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ status: string; conversation_id: string }>>`
        SELECT status, conversation_id FROM agent_conversation_runs WHERE id = ${runId}::uuid FOR UPDATE
      `
      if (locked?.status !== 'running') return
      const last = await tx.agentConversationEvent.findFirst({ where: { runId }, orderBy: { id: 'desc' }, select: { id: true } })
      await tx.agentConversationEvent.create({ data: {
        runId, id: (last?.id ?? 0) + 1, type: event.type, data: event.data as Prisma.InputJsonValue,
      } })

      if (event.type === 'completed' || event.type === 'runFailed') {
        const status = event.type === 'completed' ? 'completed' : 'failed'
        await tx.agentConversationRun.update({ where: { id: runId }, data: { status } })
        await tx.agentConversation.update({ where: { id: locked.conversation_id }, data: { updatedAt: new Date() } })
      }
      if (event.type === 'queryResult' || event.type === 'analysisResult') {
        await tx.agentConversation.update({ where: { id: locked.conversation_id }, data: { previousFilters: { ...event.data.filters } } })
      }
    })
  }

  async events(runId: string, afterEventId: number): Promise<AgentRunEvent[]> {
    return await this.prisma.agentConversationEvent.findMany({
      where: { runId, id: { gt: afterEventId } }, orderBy: { id: 'asc' }, take: 100,
      select: { id: true, type: true, data: true },
    }) as unknown as AgentRunEvent[]
  }
}
