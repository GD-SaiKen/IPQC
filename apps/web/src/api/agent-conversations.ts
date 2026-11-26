import { request } from '@/utils/request'

import type { AgentFilters } from './quality-agent'

export interface ConversationSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export type PreviewStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'unavailable'

export interface ConversationMessage {
  id: string
  type: string
  data: unknown
}

export interface ConversationRun {
  id: string
  message: string
  status: 'running' | 'completed' | 'failed'
  createdAt: string
  lastEventId: number
  messages: ConversationMessage[]
}

export interface ConversationPage<T> {
  list: T[]
  page: number
  pageSize: number
  total: number
}

export interface ConversationDetail extends ConversationSummary {
  referencedRowId: string | null
  previousFilters: AgentFilters | null
  runs: ConversationPage<ConversationRun>
  activeRunId: string | null
}

const CONVERSATIONS = '/agent-conversations'

export function listAgentConversations(page = 1, pageSize = 10): Promise<ConversationPage<ConversationSummary>> {
  return request.get(CONVERSATIONS, { params: { page, pageSize } })
}

export function getCurrentAgentConversation(): Promise<{ conversation: ConversationSummary | null }> {
  return request.get(`${CONVERSATIONS}/current`)
}

export function createAgentConversation(): Promise<ConversationSummary> {
  return request.post(CONVERSATIONS)
}

export function getAgentConversation(id: string, page = 1, pageSize = 10): Promise<ConversationDetail> {
  return request.get(`${CONVERSATIONS}/${encodeURIComponent(id)}`, { params: { page, pageSize } })
}

export function updateAgentConversation(
  id: string,
  input: { selected: true } | { referencedRowId: string | null },
): Promise<{ id: string; updated: true }> {
  return request.patch(`${CONVERSATIONS}/${encodeURIComponent(id)}`, input)
}
