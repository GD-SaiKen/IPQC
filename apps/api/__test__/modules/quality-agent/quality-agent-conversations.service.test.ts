import { describe, expect, it } from 'vitest'

import { snapshotRun } from '../../../modules/quality-agent/quality-agent-conversation-contracts'

describe('质量助手历史快照', () => {
  it('合并相邻文本并保留预览与后续文本的顺序及状态', () => {
    const events = [
      { id: 1, type: 'textDelta', data: { text: '你' } },
      { id: 2, type: 'textDelta', data: { text: '好' } },
      { id: 3, type: 'writePreview', data: { id: 'preview' } },
      { id: 4, type: 'textDelta', data: { text: '请确认' } },
      { id: 5, type: 'completed', data: { id: 'run' } },
    ]
    const run = snapshotRun({
      id: 'run', message: '填对策', createdAt: new Date(0), status: 'completed', events,
    }, new Map([['preview', 'confirmed']]))

    expect(run.lastEventId).toBe(5)
    expect(run.messages).toEqual([
      { id: 'run:1', type: 'textDelta', data: { text: '你好' } },
      { id: 'run:3', type: 'writePreview', data: { id: 'preview', status: 'confirmed' } },
      { id: 'run:4', type: 'textDelta', data: { text: '请确认' } },
    ])
  })
})
