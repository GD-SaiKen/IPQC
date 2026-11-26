import { createTool } from '@mastra/core/tools'
import { z } from 'zod'

import { apiError } from '../../common/api-error'
import type {
  AgentEventInput,
  AgentRunContext,
  FaAnalysisResult,
  FaFilters,
  FaQueryResult,
} from './quality-agent-contracts'
import { FA_WORKSHOP_KEYS } from './quality-agent-contracts'
import type { AgentWritePreviewsService } from './agent-write-previews.service'
import { resolveAgentRunFilters } from './quality-agent-context'
import type { QualityAgentQueryService } from './quality-agent-query.service'

const workshopKeySchema = z.union([
  z.literal('全部'),
  z.enum(FA_WORKSHOP_KEYS as unknown as [typeof FA_WORKSHOP_KEYS[number], ...typeof FA_WORKSHOP_KEYS[number][]]),
])

const faFiltersSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workshopKey: workshopKeySchema,
  partNumber: z.string().optional(),
  inspectionItem: z.string().optional(),
  stage: z.string().optional(),
  result: z.enum(['OK', 'NG']).optional(),
})

export type AgentToolEmit = (event: Extract<AgentEventInput, { type: 'queryResult' | 'analysisResult' | 'writePreview' }>) => void

export interface QualityAgentToolsParams {
  userId: string
  context: AgentRunContext
  emit: AgentToolEmit
  query: QualityAgentQueryService
  previews: AgentWritePreviewsService
  defaultFilters: FaFilters | null
}

export function createQualityAgentTools(params: QualityAgentToolsParams) {
  const mergeFilters = (input?: FaFilters): FaFilters => {
    const base = input ?? params.defaultFilters
    if (!base) {
      throw apiError(400, '缺少日期范围，请说明要查询的月份或起止日期')
    }
    return {
      ...base,
      workshopKey: input?.workshopKey ?? params.context.workshopKey,
    }
  }

  const queryFa = createTool({
    id: 'query-fa',
    description: '查询首件巡检台账明细（分页）',
    inputSchema: z.object({
      filters: faFiltersSchema.optional(),
      page: z.number().int().min(1).max(100).optional(),
      pageSize: z.number().int().min(1).max(100).optional(),
    }),
    execute: async ({ filters, page, pageSize }) => {
      const resolved = mergeFilters(filters)
      const data: FaQueryResult = await params.query.query(resolved, page ?? 1, pageSize ?? 10)
      params.emit({ type: 'queryResult', data })
      return { total: data.total, page: data.page, rowCount: data.list.length, filters: data.filters, displayedInResultCard: true }
    },
  })

  const analyzeFa = createTool({
    id: 'analyze-fa',
    description: '按检验项或车间汇总首件巡检 NG 分布',
    inputSchema: z.object({
      filters: faFiltersSchema.optional(),
      groupBy: z.enum(['inspectionItem', 'workshop']),
    }),
    execute: async ({ filters, groupBy }) => {
      const resolved = mergeFilters(filters)
      const data: FaAnalysisResult = await params.query.analyze(resolved, groupBy)
      params.emit({ type: 'analysisResult', data })
      return { ngCount: data.ngCount, total: data.total, ngRate: data.ngRate, rateTotal: data.rateTotal }
    },
  })

  const prepareFaAction = createTool({
    id: 'prepare-fa-action',
    description: '为一条 NG 记录生成对策填写预览（不直接写入台账）',
    inputSchema: z.object({
      rowId: z.string().uuid().optional(),
      filters: faFiltersSchema.optional(),
      action: z.string().min(1),
    }),
    execute: async ({ rowId, filters, action }) => {
      const target = rowId
        ? {
            rowId,
            filters: filters ? mergeFilters(filters) : params.defaultFilters ?? undefined,
          }
        : { filters: mergeFilters(filters) }
      const created = await params.previews.createPreview(params.userId, target, action)
      if (created.kind === 'candidates') {
        params.emit({ type: 'queryResult', data: created.query })
        return { status: 'needs_selection', total: created.query.total }
      }
      params.emit({ type: 'writePreview', data: created.preview })
      return { status: 'preview', previewId: created.preview.id }
    },
  })

  return { queryFa, analyzeFa, prepareFaAction }
}
