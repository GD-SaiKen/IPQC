import { describe, expect, it } from 'vitest'

import type { ConversationRun } from '@/api/agent-conversations'
import { applyRunEvent, mergeRunSnapshots } from '@/components/quality-agent/use-quality-agent'
import { presentAgentTurn } from '@/components/quality-agent/quality-agent-turn'

describe('质量助手会话事件', () => {
  it('还原跨工具事件的连续句子，并合并同条件查询卡', () => {
    const filters = { startDate: '2026-01-01', endDate: '2026-12-31', workshopKey: '全部' }
    const result = { filters, total: 255, list: [], page: 1 }
    const turn = presentAgentTurn([
      { id: '1', type: 'textDelta', data: { text: '查询 2026-' } },
      { id: '2', type: 'queryResult', data: result },
      { id: '3', type: 'queryResult', data: { ...result, page: 2 } },
      { id: '4', type: 'textDelta', data: { text: '01-01 起的明细。' } },
    ])
    expect(turn.reply?.data).toEqual({ text: '查询 2026-01-01 起的明细。' })
    expect(turn.results).toHaveLength(1)
    expect(turn.activities).toHaveLength(1)
  })
  it('刷新最近一页时保留已加载旧消息并保持流式对象', () => {
    const older: ConversationRun = {
      id: 'older', message: '较早消息', status: 'completed', createdAt: '2026-11-01', lastEventId: 2, messages: [],
    }
    const live: ConversationRun = {
      id: 'live', message: '正在生成', status: 'running', createdAt: '2026-11-02', lastEventId: 4,
      messages: [{ id: 'live:2', type: 'writePreview', data: { status: 'pending' } }],
    }
    const snapshot: ConversationRun = {
      ...live, lastEventId: 2, messages: [{ id: 'live:2', type: 'writePreview', data: { status: 'confirmed' } }],
    }

    expect(mergeRunSnapshots([older, live], [snapshot], new Map([['live', new AbortController()]]))).toEqual([older, live])
    expect(live.messages[0]?.data).toEqual({ status: 'confirmed' })
    expect(live.lastEventId).toBe(4)
  })

  it('从快照游标续接，跳过重复事件并保留文本段和卡片顺序', () => {
    const run: ConversationRun = {
      id: 'a', message: '查数据', status: 'running', createdAt: '', lastEventId: 1,
      messages: [{ id: 'a:1', type: 'textDelta', data: { text: '已收到' } }],
    }
    const other = { ...run, id: 'b', messages: [] }
    applyRunEvent(run, { id: 1, type: 'textDelta', data: { text: '重复' } })
    applyRunEvent(run, { id: 2, type: 'textDelta', data: { text: '数据' } })
    applyRunEvent(run, { id: 3, type: 'queryResult', data: {} })
    applyRunEvent(run, { id: 4, type: 'textDelta', data: { text: '查看明细' } })
    applyRunEvent(run, { id: 5, type: 'completed', data: {} })

    expect(run.messages).toEqual([
      { id: 'a:1', type: 'textDelta', data: { text: '已收到数据' } },
      { id: 'a:3', type: 'queryResult', data: {} },
      { id: 'a:4', type: 'textDelta', data: { text: '查看明细' } },
    ])
    expect(run.status).toBe('completed')
    expect(other.messages).toEqual([])
  })
})
