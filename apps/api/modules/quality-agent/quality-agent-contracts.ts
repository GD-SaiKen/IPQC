import type { AgentConfig, ToolsInput } from '@mastra/core/agent'
import type { MastraModelOutput } from '@mastra/core/stream'

export const QUALITY_AGENT_ID = 'ipqc-quality-agent' as const

export interface QualityAgentStreamRunInput {
  message: string
}

export type QualityAgentModelOverride = NonNullable<AgentConfig['model']>

export interface QualityAgentStreamRunOptions {
  abortSignal?: AbortSignal
  model?: QualityAgentModelOverride
  tools?: ToolsInput
  instructions?: string
}

export type QualityAgentStreamRun = MastraModelOutput

export const FA_WORKSHOP_KEYS = ['注塑', '注塑毛边', '压铸', '五金', '涂装', '印刷'] as const
export type FaWorkshopKey = (typeof FA_WORKSHOP_KEYS)[number]

export interface FaFilters {
  startDate: string
  endDate: string
  workshopKey: FaWorkshopKey | '全部'
  partNumber?: string
  inspectionItem?: string
  stage?: string
  result?: 'OK' | 'NG'
}

export interface FaRow {
  id: string
  date: string
  workshopKey: string
  partNumber: string
  inspectionItem: string
  stage: string
  result: string
}

export interface FaQueryResult {
  filters: FaFilters
  list: FaRow[]
  total: number
  page: number
  pageSize: number
  queriedAt: string
}

export type FaAnalysisGroup =
  | ({ kind: 'inspectionItem'; label: string; filters: FaFilters; ngCount: number })
  | ({
      kind: 'workshop'
      label: string
      filters: FaFilters
      ngCount: number
      total: number
      ngRate: number | null
    })

export interface FaAnalysisResult {
  filters: FaFilters
  queriedAt: string
  total: number
  ngCount: number
  ngRate: number | null
  rateTotal: number
  groups: FaAnalysisGroup[]
}

export type FaLedgerRecord = {
  id: string
  date: string
  dept: string
  pn: string
  item: string
  stage: string
  result: string
  action?: string
}

export const AGENT_WRITE_PREVIEW_TTL_MS = 10 * 60 * 1000

export type AgentWritePreviewStatus = 'pending' | 'confirmed' | 'cancelled'

export interface FaRowWithAction extends FaRow {
  action: string
}

export interface AgentWritePreviewPayload {
  id: string
  row: FaRowWithAction
  before: { action: string }
  after: { action: string }
  expiresAt: string
}

export type CreatePreviewTarget =
  | { rowId: string; filters?: FaFilters }
  | { filters: FaFilters; rowId?: never }

export type CreatePreviewResult =
  | { kind: 'preview'; preview: AgentWritePreviewPayload }
  | { kind: 'candidates'; query: FaQueryResult }

export interface AgentRunContext {
  routeName: string
  workshopKey: FaWorkshopKey | '全部'
  boardMonth: number
  referencedRowId?: string
  previousFilters?: FaFilters
}

export interface CreateAgentRunInput {
  conversationId: string
  clientRequestId: string
  message: string
  context: Pick<AgentRunContext, 'routeName' | 'workshopKey' | 'boardMonth'>
}

export type AgentRunEvent =
  | { id: number; type: 'textDelta'; data: { text: string } }
  | { id: number; type: 'replyReset'; data: { ok: true } }
  | { id: number; type: 'toolProgress'; data: { callId: string; tool: string; status: 'running' | 'completed' | 'failed' } }
  | { id: number; type: 'queryResult'; data: FaQueryResult }
  | { id: number; type: 'analysisResult'; data: FaAnalysisResult }
  | { id: number; type: 'writePreview'; data: AgentWritePreviewPayload }
  | { id: number; type: 'completed'; data: { id: string } }
  | { id: number; type: 'runFailed'; data: { code: number; message: string } }
  | { id: number; type: 'heartbeat'; data: { ok: true } }

type PersistedAgentEvent = Exclude<AgentRunEvent, { type: 'heartbeat' }>
export type AgentEventInput = { [Event in PersistedAgentEvent as Event['type']]: Omit<Event, 'id'> }[PersistedAgentEvent['type']]

export const AGENT_RUN_LIMITS = {
  maxRunMs: 120_000,
  sseHeartbeatMs: 15_000,
} as const
