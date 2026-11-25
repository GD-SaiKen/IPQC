import { describe, expect, it, vi } from 'vitest'

import type { AgentRunEvent, FaQueryResult } from '../../../modules/quality-agent/quality-agent-contracts'
import { createQualityAgentTools } from '../../../modules/quality-agent/quality-agent-tools'

const baseFilters = {
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  workshopKey: '注塑' as const,
}

describe('createQualityAgentTools', () => {
  it('query-fa 工具推送 queryResult 事件', async () => {
    const events: Omit<AgentRunEvent, 'id'>[] = []
    const queryResult: FaQueryResult = {
      filters: baseFilters,
      list: [],
      total: 0,
      page: 1,
      pageSize: 10,
      queriedAt: new Date().toISOString(),
    }
    const query = { query: vi.fn().mockResolvedValue(queryResult) }
    const tools = createQualityAgentTools({
      userId: 'u1',
      context: { routeName: 'fa', workshopKey: '注塑', boardMonth: 6 },
      emit: (event) => events.push(event),
      query: query as never,
      previews: { createPreview: vi.fn() } as never,
      defaultFilters: baseFilters,
    })

    await tools.queryFa.execute?.({ filters: baseFilters, page: 1, pageSize: 10 }, {} as never)
    expect(events.some((e) => e.type === 'queryResult')).toBe(true)
  })
})