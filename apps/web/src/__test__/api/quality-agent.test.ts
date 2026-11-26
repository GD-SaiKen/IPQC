import { describe, expect, it } from 'vitest'

import { parseSseBlock, readSseEvents } from '@/api/quality-agent'

describe('quality-agent SSE', () => {
  it('解析跨行事件块', () => {
    const event = parseSseBlock('event: textDelta\ndata: {"text":"你"}')
    expect(event?.type).toBe('textDelta')
    expect((event?.data as { text: string }).text).toBe('你')
  })

  it('保留事件编号与跨字节、CRLF 分片的中文', async () => {
    const bytes = new TextEncoder().encode('id: 8\r\nevent: textDelta\r\ndata: {"text":"你好"}\r\n\r\n')
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      },
    })
    const events = []
    for await (const event of readSseEvents(stream.getReader())) events.push(event)
    expect(events).toEqual([{ id: 8, type: 'textDelta', data: { text: '你好' } }])
  })
})
