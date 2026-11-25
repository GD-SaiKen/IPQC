import type { WorkshopKey } from '@/domain/ipqc/types'

export interface AgentLedgerRouteQuery {
  ws?: WorkshopKey | '全部'
  dateFrom?: string
  dateTo?: string
  partNumber?: string
  inspectionItem?: string
  stage?: string
  result?: 'OK' | 'NG'
  rowId?: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseAgentLedgerQuery(query: Record<string, unknown>): AgentLedgerRouteQuery {
  const out: AgentLedgerRouteQuery = {}
  const ws = typeof query.ws === 'string' ? query.ws : undefined
  if (ws) out.ws = ws as AgentLedgerRouteQuery['ws']
  if (typeof query.dateFrom === 'string' && DATE_RE.test(query.dateFrom)) out.dateFrom = query.dateFrom
  if (typeof query.dateTo === 'string' && DATE_RE.test(query.dateTo)) out.dateTo = query.dateTo
  if (typeof query.partNumber === 'string') out.partNumber = query.partNumber
  if (typeof query.inspectionItem === 'string') out.inspectionItem = query.inspectionItem
  if (typeof query.stage === 'string') out.stage = query.stage
  if (query.result === 'OK' || query.result === 'NG') out.result = query.result
  if (typeof query.rowId === 'string' && query.rowId) out.rowId = query.rowId
  return out
}

export function buildFaAgentRouteQuery(
  input: AgentLedgerRouteQuery,
): Record<string, string> {
  const q: Record<string, string> = {}
  if (input.ws) q.ws = input.ws
  if (input.dateFrom) q.dateFrom = input.dateFrom
  if (input.dateTo) q.dateTo = input.dateTo
  if (input.partNumber) q.partNumber = input.partNumber
  if (input.inspectionItem !== undefined) q.inspectionItem = input.inspectionItem
  if (input.stage) q.stage = input.stage
  if (input.result) q.result = input.result
  if (input.rowId) q.rowId = input.rowId
  return q
}

export function hasAgentDateRange(query: AgentLedgerRouteQuery): boolean {
  return Boolean(query.dateFrom && query.dateTo)
}