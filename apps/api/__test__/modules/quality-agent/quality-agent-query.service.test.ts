import { describe, expect, it } from 'vitest'

import type { FaFilters, FaLedgerRecord } from '../../../modules/quality-agent/quality-agent-contracts'
import {
  buildFaAnalysisResult,
  buildFaQueryResult,
  normalizeFaWorkshopKey,
  parseFaLedgerDate,
  shortFaDept,
} from '../../../modules/quality-agent/quality-agent-fa-core'

const baseFilters: FaFilters = {
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  workshopKey: '全部',
}

function row(partial: Partial<FaLedgerRecord> & Pick<FaLedgerRecord, 'id'>): FaLedgerRecord {
  return {
    date: '2026-06-15',
    dept: '注塑',
    pn: 'PN-1',
    item: '尺寸',
    stage: '量产',
    result: 'OK',
    ...partial,
  }
}

describe('quality-agent-fa-core', () => {
  it('跨年同月只匹配指定年份区间', () => {
    const rows = [
      row({ id: 'a', date: '2025-06-10' }),
      row({ id: 'b', date: '2026-06-10' }),
    ]
    const result = buildFaQueryResult(rows, baseFilters)
    expect(result.total).toBe(1)
    expect(result.list[0]?.id).toBe('b')
  })

  it('非法日期与无年份格式排除在日期筛选外', () => {
    expect(parseFaLedgerDate('06-15')).toBeNull()
    expect(parseFaLedgerDate('2026-13-40')).toBeNull()
    const rows = [
      row({ id: 'bad-date', date: '6/15' }),
      row({ id: 'good', date: '2026-06-15' }),
    ]
    const result = buildFaQueryResult(rows, baseFilters)
    expect(result.total).toBe(1)
    expect(result.list[0]?.id).toBe('good')
  })

  it('毛边别名映射为注塑毛边', () => {
    expect(shortFaDept('毛边车间')).toBe('注塑毛边')
    expect(normalizeFaWorkshopKey('注塑毛边车间')).toBe('注塑毛边')
    const rows = [row({ id: 'bur', dept: '毛边', result: 'NG' })]
    const result = buildFaQueryResult(rows, { ...baseFilters, workshopKey: '注塑毛边', result: 'NG' })
    expect(result.total).toBe(1)
  })

  it('同日按 id 稳定排序且分页一致', () => {
    const rows = [
      row({ id: 'c', date: '2026-06-20' }),
      row({ id: 'a', date: '2026-06-20' }),
      row({ id: 'b', date: '2026-06-20' }),
    ]
    const page1 = buildFaQueryResult(rows, baseFilters, 1, 2)
    const page2 = buildFaQueryResult(rows, baseFilters, 2, 2)
    expect(page1.list.map((r) => r.id)).toEqual(['a', 'b'])
    expect(page2.list.map((r) => r.id)).toEqual(['c'])
  })

  it('聚合覆盖完整命中范围（含第二页 NG）', () => {
    const rows: FaLedgerRecord[] = []
    for (let i = 1; i <= 21; i += 1) {
      rows.push(
        row({
          id: `id-${String(i).padStart(2, '0')}`,
          date: `2026-06-${String(i).padStart(2, '0')}`,
          result: i === 21 ? 'NG' : 'OK',
          dept: '注塑',
        }),
      )
    }
    const query = buildFaQueryResult(rows, { ...baseFilters, workshopKey: '注塑' }, 1, 10)
    const analysis = buildFaAnalysisResult(
      rows,
      { ...baseFilters, workshopKey: '注塑', result: 'NG' },
      'workshop',
    )
    expect(query.total).toBe(21)
    expect(query.list).toHaveLength(10)
    expect(analysis.ngCount).toBe(1)
    expect(analysis.ngRate).toBeCloseTo((1 / 21) * 100, 5)
    expect(analysis.total).toBe(1)
    expect(analysis.rateTotal).toBe(21)
  })

  it('车间零 NG 与无样本可区分', () => {
    const rows = [
      row({ id: 'inj-ok', dept: '注塑', result: 'OK' }),
      row({ id: 'inj-ng', dept: '注塑', result: 'NG' }),
    ]
    const analysis = buildFaAnalysisResult(rows, baseFilters, 'workshop')
    const injection = analysis.groups.find((g) => g.kind === 'workshop' && g.label === '注塑')
    const hardware = analysis.groups.find((g) => g.kind === 'workshop' && g.label === '五金')
    expect(injection && injection.kind === 'workshop' && injection.ngRate).toBeCloseTo(50, 5)
    expect(hardware && hardware.kind === 'workshop' && hardware.ngRate).toBeNull()
    expect(hardware && hardware.kind === 'workshop' && hardware.total).toBe(0)
  })

  it('空检验项可归组并下钻', () => {
    const rows = [
      row({ id: 'empty-item', item: '', result: 'NG' }),
      row({ id: 'has-item', item: '外观', result: 'NG' }),
    ]
    const analysis = buildFaAnalysisResult(
      rows,
      { ...baseFilters, result: 'NG' },
      'inspectionItem',
    )
    const empty = analysis.groups.find((g) => g.label === '未填写检验项')
    expect(empty?.ngCount).toBe(1)
    expect(empty?.filters.inspectionItem).toBe('')
    const drill = buildFaQueryResult(rows, empty!.filters)
    expect(drill.total).toBe(1)
    expect(drill.list[0]?.id).toBe('empty-item')
  })
})
