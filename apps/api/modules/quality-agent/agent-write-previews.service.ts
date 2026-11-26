import { Inject, Injectable } from '@nestjs/common'

import { apiError } from '../../common/api-error'
import { PrismaService } from '../../common/prisma/prisma.service'
import { sanitizeText } from '../ledger/text-value'
import {
  AGENT_WRITE_PREVIEW_TTL_MS,
  type AgentWritePreviewPayload,
  type CreatePreviewResult,
  type CreatePreviewTarget,
  type FaQueryResult,
} from './quality-agent-contracts'
import { isNgResult, toFaRow } from './quality-agent-fa-core'
import { QualityAgentQueryService } from './quality-agent-query.service'
import type { PreviewStatus } from './quality-agent-conversation-contracts'

const FA_ACTION_MAX = 500

function toPreviewPayload(
  preview: {
    id: string
    beforeAction: string
    afterAction: string
    expiresAt: Date
  },
  row: {
    id: string
    date: string
    dept: string
    pn: string
    item: string
    stage: string
    result: string
    action: string
  },
): AgentWritePreviewPayload {
  const mapped = toFaRow({
    id: row.id,
    date: row.date,
    dept: row.dept,
    pn: row.pn,
    item: row.item,
    stage: row.stage,
    result: row.result,
    action: row.action,
  })
  return {
    id: preview.id,
    row: { ...mapped, action: row.action },
    before: { action: preview.beforeAction },
    after: { action: preview.afterAction },
    expiresAt: preview.expiresAt.toISOString(),
  }
}

@Injectable()
export class AgentWritePreviewsService {
  async getStatusByIds(userId: string, ids: string[]): Promise<Map<string, PreviewStatus>> {
    if (!ids.length) return new Map()
    const previews = await this.prisma.agentWritePreview.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true, rowId: true, status: true, expiresAt: true },
    })
    const now = Date.now()
    const pendingRows = previews.flatMap(({ rowId, status, expiresAt }) => (
      status === 'pending' && expiresAt.getTime() > now ? [rowId] : []
    ))
    const rows = pendingRows.length ? await this.prisma.ledgerFa.findMany({
      where: { id: { in: pendingRows } }, select: { id: true },
    }) : []
    const rowIds = new Set(rows.map((row) => row.id))
    return new Map(previews.map(({ id, rowId, status, expiresAt }) => {
      if (status === 'confirmed' || status === 'cancelled') return [id, status]
      if (expiresAt.getTime() <= now) return [id, 'expired']
      return [id, rowIds.has(rowId) ? 'pending' : 'unavailable']
    }))
  }

  @Inject(PrismaService)
  private readonly prisma!: PrismaService

  @Inject(QualityAgentQueryService)
  private readonly query!: QualityAgentQueryService

  sanitizeFaAction(raw: unknown): string {
    const sanitized = sanitizeText('action', raw, FA_ACTION_MAX)
    if (!sanitized.ok) {
      throw apiError(400, sanitized.message)
    }
    if (!sanitized.value) {
      throw apiError(400, '对策内容不能为空')
    }
    return sanitized.value
  }

  async createPreview(
    userId: string,
    target: CreatePreviewTarget,
    action: string,
  ): Promise<CreatePreviewResult> {
    const nextAction = this.sanitizeFaAction(action)
    let rowId = 'rowId' in target && target.rowId ? target.rowId : undefined

    if (!rowId) {
      if (!('filters' in target) || !target.filters) {
        throw apiError(400, '请指定记录或筛选条件')
      }
      const candidates = await this.query.query({ ...target.filters, result: 'NG' }, 1, 100)
      if (candidates.total === 0) {
        throw apiError(404, '未找到可填写的 NG 记录')
      }
      if (candidates.total > 1) {
        return { kind: 'candidates', query: candidates as FaQueryResult }
      }
      rowId = candidates.list[0]!.id
    }

    const row = await this.prisma.ledgerFa.findUnique({ where: { id: rowId } })
    if (!row) {
      throw apiError(404, '记录不存在或已删除')
    }
    if (!isNgResult(row.result)) {
      throw apiError(409, '目标记录已不是 NG，请重新选择')
    }
    if ('filters' in target && target.filters) {
      const verify = await this.query.query(
        { ...target.filters, result: 'NG' },
        1,
        100,
      )
      if (!verify.list.some((item) => item.id === rowId)) {
        throw apiError(409, '记录不在当前筛选范围内')
      }
    }

    const expiresAt = new Date(Date.now() + AGENT_WRITE_PREVIEW_TTL_MS)
    const created = await this.prisma.agentWritePreview.create({
      data: {
        userId,
        rowId: row.id,
        beforeAction: row.action,
        afterAction: nextAction,
        rowUpdatedAt: row.updatedAt,
        status: 'pending',
        expiresAt,
      },
    })

    return {
      kind: 'preview',
      preview: toPreviewPayload(created, row),
    }
  }

  async decide(
    userId: string,
    previewId: string,
    decision: 'confirm' | 'cancel',
  ): Promise<{ id: string; updated: true }> {
    const preview = await this.prisma.agentWritePreview.findUnique({ where: { id: previewId } })
    if (!preview) {
      throw apiError(404, '预览不存在')
    }
    if (preview.userId !== userId) {
      throw apiError(403, '无权操作此预览')
    }
    if (preview.status === 'confirmed') {
      if (decision === 'cancel') throw apiError(409, '预览已确认，无法取消')
      return { id: previewId, updated: true }
    }
    if (preview.status === 'cancelled') {
      throw apiError(409, '预览已取消')
    }
    if (preview.expiresAt.getTime() <= Date.now()) {
      throw apiError(409, '预览已过期，请重新生成')
    }

    if (decision === 'cancel') {
      const cancelled = await this.prisma.agentWritePreview.updateMany({
        where: { id: previewId, userId, status: 'pending' },
        data: { status: 'cancelled' },
      })
      if (cancelled.count === 0) {
        const latest = await this.prisma.agentWritePreview.findUnique({ where: { id: previewId } })
        if (latest?.status === 'confirmed') {
          throw apiError(409, '预览已确认，无法取消')
        }
        if (latest?.status === 'cancelled') {
          return { id: previewId, updated: true }
        }
        throw apiError(409, '预览状态已变化，请刷新后重试')
      }
      return { id: previewId, updated: true }
    }

    return this.prisma.$transaction(async (tx) => {
      const row = await tx.ledgerFa.findUnique({ where: { id: preview.rowId } })
      if (!row) {
        throw apiError(404, '记录已删除')
      }
      if (!isNgResult(row.result)) {
        throw apiError(409, '目标记录已不是 NG')
      }
      if (row.action !== preview.beforeAction || row.updatedAt.getTime() !== preview.rowUpdatedAt.getTime()) {
        throw apiError(409, '记录已被修改，请重新生成预览')
      }

      const ledgerUpdated = await tx.ledgerFa.updateMany({
        where: {
          id: preview.rowId,
          action: preview.beforeAction,
          updatedAt: preview.rowUpdatedAt,
        },
        data: { action: preview.afterAction },
      })
      if (ledgerUpdated.count === 0) {
        throw apiError(409, '记录已被修改，请重新生成预览')
      }

      await tx.agentWriteAudit.create({
        data: {
          previewId: preview.id,
          userId,
          rowId: preview.rowId,
          beforeAction: preview.beforeAction,
          afterAction: preview.afterAction,
        },
      })

      const closed = await tx.agentWritePreview.updateMany({
        where: { id: previewId, userId, status: 'pending' },
        data: { status: 'confirmed' },
      })
      if (closed.count === 0) {
        const latest = await tx.agentWritePreview.findUnique({ where: { id: previewId } })
        if (latest?.status === 'confirmed') {
          return { id: previewId, updated: true }
        }
        throw apiError(409, '预览状态已变化，请刷新后重试')
      }

      return { id: previewId, updated: true as const }
    })
  }
}
