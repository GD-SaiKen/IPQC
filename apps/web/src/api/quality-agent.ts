import { notifySessionExpired } from '@/stores/auth'
import { request } from '@/utils/request'
import type { WorkshopFilter } from '@/domain/ipqc/types'

export interface AgentRunContext {
  routeName: string
  workshopKey: WorkshopFilter
  boardMonth: number
}

export interface AgentFilters {
  startDate: string
  endDate: string
  workshopKey: string
  partNumber?: string
  inspectionItem?: string
  stage?: string
  result?: 'OK' | 'NG'
}

export interface CreateAgentRunInput {
  conversationId: string
  clientRequestId: string
  message: string
  context: AgentRunContext
}

export type AgentSseEvent = { id: number; type: string; data: unknown }

function apiBase(): string {
  const base = import.meta.env.BASE_URL ?? '/'
  return base.replace(/\/$/, '') + '/api'
}

export function createAgentRun(input: CreateAgentRunInput): Promise<{ id: string }> {
  return request.post('/agent-runs', input)
}

export function parseSseBlock(block: string): AgentSseEvent | null {
  let id = 0
  let type = 'message'
  const dataLines: string[] = []
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('id:')) id = Number(line.slice(3).trim())
    else if (line.startsWith('event:')) type = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''))
  }
  if (!dataLines.length || !Number.isSafeInteger(id) || id < 0) return null
  try {
    return { id, type, data: JSON.parse(dataLines.join('\n')) }
  } catch {
    return null
  }
}

export async function* readSseEvents(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): AsyncGenerator<AgentSseEvent> {
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let separator = /\r?\n\r?\n/.exec(buffer)
    while (separator) {
      const event = parseSseBlock(buffer.slice(0, separator.index))
      buffer = buffer.slice(separator.index + separator[0].length)
      if (event) yield event
      separator = /\r?\n\r?\n/.exec(buffer)
    }
  }
}

export async function subscribeAgentRun(
  id: string,
  signal: AbortSignal,
  onEvent: (event: AgentSseEvent) => void,
  afterEventId = 0,
): Promise<void> {
  const res = await fetch(apiBase() + '/agent-runs/' + encodeURIComponent(id) + '/events', {
    credentials: 'include',
    signal,
    headers: { Accept: 'text/event-stream', 'Last-Event-ID': String(afterEventId) },
  })
  if (res.status === 401) {
    notifySessionExpired()
    throw new Error('请先登录')
  }
  if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
    const body = await res.json().catch(() => null)
    throw new Error(typeof body?.message === 'string' ? body.message : '无法连接助手')
  }
  const reader = res.body.getReader()
  try {
    for await (const event of readSseEvents(reader)) {
      onEvent(event)
      if (event.type === 'completed' || event.type === 'runFailed') return
    }
    if (!signal.aborted) throw new Error('连接中断，已保留当前回复')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function updateAgentWritePreview(
  id: string,
  decision: 'confirm' | 'cancel',
): Promise<{ id: string; updated: true }> {
  return request.patch('/agent-write-previews/' + encodeURIComponent(id), { decision })
}
