import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@prisma/client'

import { AgentWritePreviewsService } from '../../../modules/quality-agent/agent-write-previews.service'
import { QualityAgentQueryService } from '../../../modules/quality-agent/quality-agent-query.service'

const testDb = process.env.IPQC_TEST_DATABASE_URL?.trim()

const runIntegration = testDb
  ? describe
  : () => {
      describe.skip('AgentWritePreviewsService integration（未设置 IPQC_TEST_DATABASE_URL）', () => {})
    }

runIntegration('AgentWritePreviewsService integration', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: testDb! } } })
  let service: AgentWritePreviewsService
  let userId: string
  let rowId: string

  beforeAll(async () => {
    const query = new QualityAgentQueryService()
    service = new AgentWritePreviewsService()
    Object.assign(query, { prisma })
    Object.assign(service, { prisma, query })

    userId = randomUUID()
    await prisma.user.create({
      data: {
        id: userId,
        phone: `138${String(Date.now()).slice(-8)}`,
        displayName: '集成测试',
        role: 'admin',
      },
    })

    const row = await prisma.ledgerFa.create({
      data: {
        date: '2026-06-12',
        dept: '注塑',
        pn: 'INT-ROW',
        item: '尺寸',
        stage: '量产',
        result: 'NG',
        action: '旧对策',
      },
    })
    rowId = row.id
  })

  afterAll(async () => {
    await prisma.agentWriteAudit.deleteMany({ where: { rowId } })
    await prisma.agentWritePreview.deleteMany({ where: { rowId } })
    await prisma.ledgerFa.deleteMany({ where: { id: rowId } })
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.$disconnect()
  })

  it('并发确认只写入一次台账与审计', async () => {
    const created = await service.createPreview(
      userId,
      {
        rowId,
        filters: {
          startDate: '2026-06-01',
          endDate: '2026-06-30',
          workshopKey: '注塑',
        },
      },
      '集成测试对策',
    )
    expect(created.kind).toBe('preview')
    if (created.kind !== 'preview') return
    const previewId = created.preview.id

    const [first, second] = await Promise.allSettled([
      service.decide(userId, previewId, 'confirm'),
      service.decide(userId, previewId, 'confirm'),
    ])

    const successes = [first, second].filter((r) => r.status === 'fulfilled')
    expect(successes.length).toBeGreaterThanOrEqual(1)

    const row = await prisma.ledgerFa.findUnique({ where: { id: rowId } })
    expect(row?.action).toBe('集成测试对策')
    const audits = await prisma.agentWriteAudit.findMany({ where: { previewId } })
    expect(audits).toHaveLength(1)
  })
})