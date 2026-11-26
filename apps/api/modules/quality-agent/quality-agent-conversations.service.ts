import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiError } from '../../common/api-error'
import { PrismaService } from '../../common/prisma/prisma.service'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import { snapshotRun } from './quality-agent-conversation-contracts'
import type { UpdateAgentConversationDto } from './dto/update-agent-conversation.dto'
import { QualityAgentRunPersistenceService } from './quality-agent-run-persistence.service'

const SUMMARY = { id: true, title: true, createdAt: true, updatedAt: true } as const
const ORDER = [{ updatedAt: 'desc' }, { id: 'desc' }] as const

function skipRows(page: number, pageSize: number): number {
  const skip = (page - 1) * pageSize
  if (skip > 100_000) throw apiError(400, '页码超出可查询范围')
  return skip
}

@Injectable()
export class QualityAgentConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly previews: AgentWritePreviewsService,
    private readonly runs: QualityAgentRunPersistenceService,
  ) {}

  async list(userId: string, page: number, pageSize: number) {
    const where = { userId }
    const [list, total] = await this.prisma.$transaction([
      this.prisma.agentConversation.findMany({ where, select: SUMMARY, orderBy: [...ORDER], skip: skipRows(page, pageSize), take: pageSize }),
      this.prisma.agentConversation.count({ where }),
    ])
    return { list, total, page, pageSize }
  }

  async getCurrent(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { lastAgentConversationId: true } })
    const selected = user?.lastAgentConversationId
    const conversation = (selected ? await this.prisma.agentConversation.findFirst({
      where: { id: selected, userId }, select: SUMMARY,
    }) : null) ?? await this.prisma.agentConversation.findFirst({
      where: { userId }, select: SUMMARY, orderBy: [...ORDER],
    })
    return { conversation }
  }

  create(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.agentConversation.create({ data: { userId }, select: SUMMARY })
      await tx.user.update({ where: { id: userId }, data: { lastAgentConversationId: conversation.id } })
      return conversation
    })
  }

  async detail(userId: string, id: string, page: number, pageSize: number) {
    await this.runs.reconcileInterrupted(userId)
    const where = { conversationId: id }
    const [conversation, rows, total, active] = await this.prisma.$transaction([
      this.prisma.agentConversation.findUnique({ where: { id } }),
      this.prisma.agentConversationRun.findMany({
        where: { ...where, userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: skipRows(page, pageSize), take: pageSize, include: { events: { orderBy: { id: 'asc' } } },
      }),
      this.prisma.agentConversationRun.count({ where: { ...where, userId } }),
      this.prisma.agentConversationRun.findFirst({ where: { ...where, userId, status: 'running' }, select: { id: true } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
    this.assertOwner(conversation, userId)
    const previewIds = rows.flatMap((run) => run.events.flatMap((event) => {
      if (event.type !== 'writePreview') return []
      return [(event.data as { id: string }).id]
    }))
    const statuses = await this.previews.getStatusByIds(userId, [...new Set(previewIds)])
    const { userId: owner, ...detail } = conversation
    return {
      ...detail,
      runs: { list: rows.map((run) => snapshotRun(run, statuses)), total, page, pageSize },
      activeRunId: active?.id ?? null,
    }
  }

  update(userId: string, id: string, input: UpdateAgentConversationDto) {
    if ((input.selected === true) === (input.referencedRowId !== undefined)) {
      throw apiError(400, '请选择会话或提供引用记录')
    }
    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.agentConversation.findUnique({ where: { id } })
      this.assertOwner(conversation, userId)
      if (input.selected === true) {
        await tx.user.update({ where: { id: userId }, data: { lastAgentConversationId: id } })
      } else if (input.referencedRowId !== undefined) {
        await tx.agentConversation.update({ where: { id }, data: { referencedRowId: input.referencedRowId } })
      }
      return { id, updated: true as const }
    })
  }

  private assertOwner<T extends { userId: string }>(conversation: T | null, userId: string): asserts conversation is T {
    if (!conversation) throw apiError(404, '对话不存在')
    if (conversation.userId !== userId) throw apiError(403, '无权访问此对话')
  }
}
