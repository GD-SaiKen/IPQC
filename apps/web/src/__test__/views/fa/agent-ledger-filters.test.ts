import { describe, expect, it } from 'vitest'

import { buildFaAgentRouteQuery, hasAgentDateRange, parseAgentLedgerQuery } from '@/views/fa/agent-ledger-filters'

describe('agent-ledger-filters', () => {
  it('解析并还原 FA 路由筛选', () => {
    const query = parseAgentLedgerQuery({
      ws: '注塑',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-30',
      result: 'NG',
      rowId: 'row-1',
    })
    expect(hasAgentDateRange(query)).toBe(true)
    expect(buildFaAgentRouteQuery(query)).toEqual({
      ws: '注塑',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-30',
      result: 'NG',
      rowId: 'row-1',
    })
  })
})