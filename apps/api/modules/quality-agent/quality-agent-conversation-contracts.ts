import type { AgentRunEvent, AgentWritePreviewStatus } from './quality-agent-contracts'

export type StoredEvent = { id: number; type: string; data: unknown }
export type PreviewStatus = AgentWritePreviewStatus | 'expired' | 'unavailable'

export function snapshotRun(
  run: { id: string; message: string; createdAt: Date; status: string; events: StoredEvent[] },
  previewStatuses: ReadonlyMap<string, PreviewStatus>,
) {
  const messages: Array<{ id: string; type: string; data: unknown }> = []
  for (const event of run.events) {
    const { type, data } = event as AgentRunEvent
    if (type === 'completed' || type === 'heartbeat') continue
    if (type === 'replyReset') {
      for (let index = messages.length - 1; index >= 0; index--) {
        if (messages[index]?.type === 'textDelta') messages.splice(index, 1)
      }
      continue
    }

    const last = messages.at(-1)
    if (type === 'textDelta' && last?.type === 'textDelta') {
      last.data = { text: (last.data as { text: string }).text + data.text }
      continue
    }
    messages.push({
      id: `${run.id}:${event.id}`,
      type,
      data: type === 'writePreview' ? { ...data, status: previewStatuses.get(data.id) ?? 'unavailable' } : data,
    })
  }
  return {
    id: run.id,
    message: run.message,
    status: run.status,
    createdAt: run.createdAt,
    lastEventId: run.events.at(-1)?.id ?? 0,
    messages,
  }
}
