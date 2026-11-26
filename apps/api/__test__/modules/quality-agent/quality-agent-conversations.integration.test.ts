import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { PrismaService } from '../../../common/prisma/prisma.service'
import { AgentWritePreviewsService } from '../../../modules/quality-agent/agent-write-previews.service'
import type { CreateAgentRunInput } from '../../../modules/quality-agent/quality-agent-contracts'
import { QualityAgentConversationsService } from '../../../modules/quality-agent/quality-agent-conversations.service'
import type { QualityAgentQueryService } from '../../../modules/quality-agent/quality-agent-query.service'
import { QualityAgentRunPersistenceService } from '../../../modules/quality-agent/quality-agent-run-persistence.service'
import { QualityAgentRunsService } from '../../../modules/quality-agent/quality-agent-runs.service'
import type { QualityAgentRuntimeService } from '../../../modules/quality-agent/quality-agent-runtime.service'

const url = process.env.IPQC_TEST_DATABASE_URL

describe.skipIf(!url)('质量助手会话数据库', () => {
  let prisma: PrismaService
  let conversations: QualityAgentConversationsService
  let persistence: QualityAgentRunPersistenceService
  let previews: AgentWritePreviewsService
  const users: string[] = []

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url }) as PrismaService
    persistence = new QualityAgentRunPersistenceService(prisma)
    previews = new AgentWritePreviewsService()
    Object.assign(previews, { prisma })
    conversations = new QualityAgentConversationsService(prisma, previews, persistence)
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: users } } })
    await prisma.$disconnect()
  })

  async function user() {
    const bytes = randomUUID().replace(/\D/g, '').padEnd(10, '0')
    const account = await prisma.user.create({ data: { phone: '9' + bytes.slice(0, 10), displayName: '会话测试' } })
    users.push(account.id)
    return account.id
  }

  function input(conversationId: string): CreateAgentRunInput {
    return {
      conversationId, clientRequestId: randomUUID(), message: '查本月 NG',
      context: { routeName: 'fa', workshopKey: '注塑', boardMonth: 6 },
    }
  }

  it('按账号恢复用户选择，历史列表隔离，跨账号访问拒绝', async () => {
    const owner = await user()
    const other = await user()
    expect(await conversations.getCurrent(owner)).toEqual({ conversation: null })
    const first = await conversations.create(owner)
    await conversations.create(owner)
    await conversations.update(owner, first.id, { selected: true })
    expect((await conversations.getCurrent(owner)).conversation?.id).toBe(first.id)
    expect(await conversations.list(other, 1, 10)).toEqual({ list: [], total: 0, page: 1, pageSize: 10 })
    await expect(conversations.detail(other, first.id, 1, 10)).rejects.toMatchObject({ status: 403 })
    await expect(conversations.update(other, first.id, { selected: true })).rejects.toMatchObject({ status: 403 })
    await expect(persistence.beginRun(other, input(first.id))).rejects.toMatchObject({ status: 403 })
  })

  it('并发请求复用轮次，取消订阅不释放执行锁，续接跳过快照内容', async () => {
    const owner = await user()
    const other = await user()
    const conversation = await conversations.create(owner)
    let finish!: () => void
    const hold = new Promise<void>((resolve) => { finish = resolve })
    const runtime = {
      assertAvailable: vi.fn(),
      streamRun: vi.fn().mockResolvedValue({
        fullStream: (async function* () {
          yield { type: 'tool-call', payload: { toolCallId: 'query', toolName: 'query-fa' } }
          yield { type: 'tool-result', payload: { toolCallId: 'query', toolName: 'query-fa' } }
          yield { type: 'step-finish' }
          yield { type: 'text-delta', payload: { text: '首段' } }
          await hold
          yield { type: 'text-delta', payload: { text: '末段' } }
        })(),
      }),
    }
    const runs = new QualityAgentRunsService(
      runtime as unknown as QualityAgentRuntimeService, {} as QualityAgentQueryService, previews, persistence,
    )
    const request = input(conversation.id)
    const [{ id }, duplicate] = await Promise.all([runs.createRun(owner, request), runs.createRun(owner, request)])
    expect(duplicate.id).toBe(id)
    await expect(runs.getRunForUser(other, id)).rejects.toMatchObject({ status: 403 })

    const connection = new AbortController()
    try {
      for await (const event of runs.subscribe(owner, id, 0, connection.signal)) {
        if (event.type === 'textDelta') {
          expect(event.data.text).toBe('首段')
          connection.abort()
          break
        }
      }
      const snapshot = await conversations.detail(owner, conversation.id, 1, 10)
      expect(snapshot.activeRunId).toBe(id)
      expect(snapshot.runs.list[0]?.lastEventId).toBe(3)
      await expect(runs.createRun(owner, input(conversation.id))).rejects.toMatchObject({ status: 409 })
      finish()
      const replay = []
      for await (const event of runs.subscribe(owner, id, 3, new AbortController().signal)) replay.push(event)
      expect(replay.map(({ id: eventId, type }) => [eventId, type])).toEqual([[4, 'textDelta'], [5, 'completed']])
      expect(runtime.streamRun).toHaveBeenCalledTimes(1)
    } finally {
      finish()
    }
  })

  it('失败保留已经提交的部分回复，并把旧进程运行状态收尾', async () => {
    const owner = await user()
    const conversation = await conversations.create(owner)
    const { id } = await persistence.beginRun(owner, input(conversation.id))
    await persistence.appendEvent(id, { type: 'textDelta', data: { text: '已收到' } })
    await prisma.agentConversationRun.update({ where: { id }, data: { createdAt: new Date(0) } })
    const detail = await conversations.detail(owner, conversation.id, 1, 10)
    expect(detail.activeRunId).toBeNull()
    expect(detail.runs.list[0]).toMatchObject({
      status: 'failed',
      lastEventId: 2,
      messages: [
        { type: 'textDelta', data: { text: '已收到' } },
        { type: 'runFailed', data: { message: '助手服务已重启，回复未完成' } },
      ],
    })
  })

  it('模型在文本流内报告失败时保留部分回复并发送失败事件', async () => {
    const owner = await user()
    const conversation = await conversations.create(owner)
    const runtime = {
      assertAvailable: vi.fn(),
      streamRun: vi.fn().mockResolvedValue({
        status: 'failed',
        error: new Error('provider unavailable'),
        fullStream: (async function* () { yield { type: 'text-delta', payload: { text: '部分回复' } } })(),
      }),
    }
    const runs = new QualityAgentRunsService(
      runtime as unknown as QualityAgentRuntimeService, {} as QualityAgentQueryService, previews, persistence,
    )
    const { id } = await runs.createRun(owner, input(conversation.id))
    const events = []
    for await (const event of runs.subscribe(owner, id, 0, new AbortController().signal)) events.push(event)
    expect(events.map((event) => event.type)).toEqual(['textDelta', 'runFailed'])
    expect((await conversations.detail(owner, conversation.id, 1, 10)).runs.list[0]?.status).toBe('failed')
  })
})
