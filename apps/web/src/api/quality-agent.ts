import { notifySessionExpired } from '@/stores/auth'

export interface AgentRunContext {
  routeName: string
  workshopKey: string
  boardMonth: number
  referencedRowId?: string
  previousFilters?: {
    startDate: string
    endDate: string
    workshopKey: string
    partNumber?: string
    inspectionItem?: string
    stage?: string
    result?: 'OK' | 'NG'
  }
}

export interface CreateAgentRunInput {
  message: string
  context: AgentRunContext
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
}

export type AgentSseEvent = {
  type: string
  data: unknown
}

function apiBase(): string {
  const base = import.meta.env.BASE_URL ?? '/'
  const normalized = base.endsWith('/') ? base.slice(0, -1) : base
  return `${normalized}/api`
}

export async function createAgentRun(input: CreateAgentRunInput): Promise<{ id: string }> {
  const res = await fetch(`${apiBase()}/agent-runs`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await res.json().catch(() => null)
  if (res.status === 401) {
    notifySessionExpired()
    throw new Error('请先登录')
  }
  if (!res.ok || !body || body.code !== 200) {
    const message = typeof body?.message === 'string' ? body.message : '助手请求失败'
    throw new Error(message)
  }
  return body.data as { id: string }
}

export function parseSseBlock(block: string): AgentSseEvent | null {
  const lines = block.split('\n')
  let type = 'message'
  const dataLines: string[] = []
  for (const line of lines) {
    if (line.startsWith('event:')) type = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  if (!dataLines.length) return null
  try {
    return { type, data: JSON.parse(dataLines.join('\n')) }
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
    let split = buffer.indexOf('\n\n')
    while (split >= 0) {
      const chunk = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      const event = parseSseBlock(chunk)
      if (event) yield event
      split = buffer.indexOf('\n\n')
    }
  }
}

export async function subscribeAgentRun(
  id: string,
  signal: AbortSignal,
  onEvent: (event: AgentSseEvent) => void,
): Promise<void> {
  const res = await fetch(`${apiBase()}/agent-runs/${encodeURIComponent(id)}/events`, {
    credentials: 'include',
    signal,
    headers: { Accept: 'text/event-stream' },
  })
  if (res.status === 401) {
    notifySessionExpired()
    throw new Error('请先登录')
  }
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null)
    const message = typeof body?.message === 'string' ? body.message : '无法连接助手'
    throw new Error(message)
  }
  const reader = res.body.getReader()
  try {
    for await (const event of readSseEvents(reader)) {
      onEvent(event)
    }
  } catch (error) {
    if (signal.aborted) return
    throw error
  }
}

export async function updateAgentWritePreview(
  id: string,
  decision: 'confirm' | 'cancel',
): Promise<{ id: string; updated: true }> {
  const res = await fetch(`${apiBase()}/agent-write-previews/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  })
  const body = await res.json().catch(() => null)
  if (res.status === 401) {
    notifySessionExpired()
    throw new Error('请先登录')
  }
  if (!res.ok || !body || body.code !== 200) {
    const message = typeof body?.message === 'string' ? body.message : '预览操作失败'
    throw new Error(message)
  }
  return body.data as { id: string; updated: true }
}