import { describe, expect, it } from 'vitest'

import { parseSseBlock } from '@/api/quality-agent'

describe('quality-agent SSE', () => {
  it('解析跨行事件块', () => {
    const event = parseSseBlock('event: textDelta\ndata: {"text":"你"}')
    expect(event?.type).toBe('textDelta')
    expect((event?.data as { text: string }).text).toBe('你')
  })
})