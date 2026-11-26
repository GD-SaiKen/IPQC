import { HttpException } from '@nestjs/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FaQueryResult } from '../../../modules/quality-agent/quality-agent-contracts'
import { AgentWritePreviewsService } from '../../../modules/quality-agent/agent-write-previews.service'
import type { QualityAgentQueryService } from '../../../modules/quality-agent/quality-agent-query.service'

const baseFilters = {
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  workshopKey: '注塑' as const,
  result: 'NG' as const,
}

function createHarness() {
  const prisma = {
    ledgerFa: {
      findUnique: vi.fn(),
    },
    agentWritePreview: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  }
  const query = {
    query: vi.fn(),
  }
  const service = new AgentWritePreviewsService()
  Object.assign(service, { prisma, query })
  return { service, prisma, query }
}

function httpMessage(error: unknown): string {
  const body = (error as HttpException).getResponse()
  return typeof body === 'object' && body && 'message' in body ? String((body as { message: string }).message) : ''
}

describe('AgentWritePreviewsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('候选不唯一时返回候选列表', async () => {
    const { service, query } = createHarness()
    const candidates: FaQueryResult = {
      filters: baseFilters,
      list: [
        {
          id: 'a',
          date: '2026-06-02',
          workshopKey: '注塑',
          partNumber: 'P1',
          inspectionItem: '',
          stage: '量产',
          result: 'NG',
        },
        {
          id: 'b',
          date: '2026-06-03',
          workshopKey: '注塑',
          partNumber: 'P2',
          inspectionItem: '',
          stage: '量产',
          result: 'NG',
        },
      ],
      total: 2,
      page: 1,
      pageSize: 100,
      queriedAt: new Date().toISOString(),
    }
    query.query.mockResolvedValue(candidates)

    const result = await service.createPreview('user-1', { filters: baseFilters }, '临时对策 A')
    expect(result.kind).toBe('candidates')
    if (result.kind === 'candidates') {
      expect(result.query.total).toBe(2)
    }
  })

  it('未引用且候选为空时返回 404', async () => {
    const { service, query } = createHarness()
    query.query.mockResolvedValue({
      filters: baseFilters,
      list: [],
      total: 0,
      page: 1,
      pageSize: 100,
      queriedAt: new Date().toISOString(),
    })
    await expect(service.createPreview('user-1', { filters: baseFilters }, '对策')).rejects.toBeInstanceOf(
      HttpException,
    )
    try {
      await service.createPreview('user-1', { filters: baseFilters }, '对策')
    } catch (error) {
      expect(httpMessage(error)).toMatch(/未找到/)
    }
  })

  it('越权用户不能确认他人预览', async () => {
    const { service, prisma } = createHarness()
    prisma.agentWritePreview.findUnique.mockResolvedValue({
      id: 'preview-1',
      userId: 'owner',
      rowId: 'row-1',
      beforeAction: '',
      afterAction: 'A',
      rowUpdatedAt: new Date(),
      status: 'pending',
      expiresAt: new Date(Date.now() + 60_000),
    })
    await expect(service.decide('other-user', 'preview-1', 'confirm')).rejects.toBeInstanceOf(HttpException)
    try {
      await service.decide('other-user', 'preview-1', 'confirm')
    } catch (error) {
      expect(httpMessage(error)).toMatch(/无权/)
    }
  })

  it('过期预览不能确认', async () => {
    const { service, prisma } = createHarness()
    prisma.agentWritePreview.findUnique.mockResolvedValue({
      id: 'preview-1',
      userId: 'user-1',
      rowId: 'row-1',
      beforeAction: '',
      afterAction: 'A',
      rowUpdatedAt: new Date(),
      status: 'pending',
      expiresAt: new Date(Date.now() - 60_000),
    })
    await expect(service.decide('user-1', 'preview-1', 'confirm')).rejects.toBeInstanceOf(HttpException)
  })

  it('可取消待确认预览', async () => {
    const { service, prisma } = createHarness()
    prisma.agentWritePreview.findUnique.mockResolvedValue({
      id: 'preview-1',
      userId: 'user-1',
      rowId: 'row-1',
      beforeAction: '',
      afterAction: 'A',
      rowUpdatedAt: new Date(),
      status: 'pending',
      expiresAt: new Date(Date.now() + 60_000),
    })
    prisma.agentWritePreview.updateMany.mockResolvedValue({ count: 1 })
    const result = await service.decide('user-1', 'preview-1', 'cancel')
    expect(result).toEqual({ id: 'preview-1', updated: true })
  })

  it('其他设备已确认后，旧卡片取消返回冲突', async () => {
    const { service, prisma } = createHarness()
    prisma.agentWritePreview.findUnique.mockResolvedValue({ userId: 'owner', status: 'confirmed' })

    await expect(service.decide('owner', 'preview-1', 'cancel')).rejects.toMatchObject({ status: 409 })
    expect(prisma.agentWritePreview.updateMany).not.toHaveBeenCalled()
  })
})
