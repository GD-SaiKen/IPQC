import { describe, expect, it } from 'vitest'

import type { ConversationRun } from '@/api/agent-conversations'
import { applyRunEvent, mergeRunSnapshots } from '@/components/quality-agent/use-quality-agent'

describe('质量助手会话事件', () => {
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
