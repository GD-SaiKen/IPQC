import {
  FA_WORKSHOP_KEYS,
  type FaAnalysisGroup,
  type FaAnalysisResult,
  type FaFilters,
  type FaLedgerRecord,
  type FaQueryResult,
  type FaRow,
  type FaWorkshopKey,
} from './quality-agent-contracts'

const FULL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const WORKSHOP_SET = new Set<string>(FA_WORKSHOP_KEYS)

export function shortFaDept(dept: unknown): string {
  const s = String(dept ?? '')
    .trim()
    .replace(/车间$/u, '')
  if (s === '毛边' || s === '毛边车间' || s === '注塑毛边车间') return '注塑毛边'
  return s
}

export function normalizeFaWorkshopKey(dept: unknown): FaWorkshopKey | null {
  const key = shortFaDept(dept)
  return WORKSHOP_SET.has(key) ? (key as FaWorkshopKey) : null
}

/** 仅接受完整 YYYY-MM-DD，且为合法日历日。 */
export function parseFaLedgerDate(value: string): string | null {
  const raw = String(value ?? '').trim()
  const m = FULL_DATE.exec(raw)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return raw
}

export function isNgResult(result: unknown): boolean {
  return String(result ?? '').trim().toUpperCase() === 'NG'
}

function inspectionItemLabel(item: string): string {
  return item.trim() === '' ? '未填写检验项' : item.trim()
}

function cloneFilters(filters: FaFilters): FaFilters {
  return { ...filters }
}

function matchesOptionalText(actual: string, expected?: string): boolean {
  if (expected === undefined || expected === '') return true
  return actual === expected
}

export function matchesFaFilters(row: FaLedgerRecord, filters: FaFilters): boolean {
  const workshopKey = normalizeFaWorkshopKey(row.dept)
  if (!workshopKey) return false
  if (filters.workshopKey !== '全部' && workshopKey !== filters.workshopKey) return false

  const isoDate = parseFaLedgerDate(row.date)
  if (!isoDate) return false
  if (isoDate < filters.startDate || isoDate > filters.endDate) return false

  if (!matchesOptionalText(row.pn.trim(), filters.partNumber?.trim())) return false
  if (filters.inspectionItem !== undefined) {
    const target = filters.inspectionItem
    if (target === '') {
      if (row.item.trim() !== '') return false
    } else if (row.item.trim() !== target) {
      return false
    }
  }
  if (!matchesOptionalText(row.stage.trim(), filters.stage?.trim())) return false
  if (filters.result !== undefined) {
    const normalized = String(row.result ?? '').trim().toUpperCase()
    if (normalized !== filters.result) return false
  }
  return true
}

export function toFaRow(row: FaLedgerRecord): FaRow {
  const workshopKey = normalizeFaWorkshopKey(row.dept) ?? shortFaDept(row.dept)
  return {
    id: row.id,
    date: parseFaLedgerDate(row.date) ?? row.date,
    workshopKey,
    partNumber: row.pn.trim(),
    inspectionItem: row.item.trim(),
    stage: row.stage.trim(),
    result: String(row.result ?? '').trim().toUpperCase(),
  }
}

export function sortFaRows<T extends { date: string; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const d = b.date.localeCompare(a.date)
    if (d !== 0) return d
    return a.id.localeCompare(b.id)
  })
}

export function filterFaRows(rows: FaLedgerRecord[], filters: FaFilters): FaLedgerRecord[] {
  return rows.filter((row) => matchesFaFilters(row, filters))
}

export function paginateFaRows<T>(rows: T[], page: number, pageSize: number): { list: T[]; total: number } {
  const safePage = Math.max(1, page)
  const safeSize = Math.min(100, Math.max(1, pageSize))
  const start = (safePage - 1) * safeSize
  return { list: rows.slice(start, start + safeSize), total: rows.length }
}

export function buildFaQueryResult(
  rows: FaLedgerRecord[],
  filters: FaFilters,
  page = 1,
  pageSize = 10,
  queriedAt = new Date().toISOString(),
): FaQueryResult {
  const matched = sortFaRows(filterFaRows(rows, filters))
  const pageResult = paginateFaRows(matched, page, pageSize)
  return {
    filters: cloneFilters(filters),
    list: pageResult.list.map(toFaRow),
    total: pageResult.total,
    page: Math.max(1, page),
    pageSize: Math.min(100, Math.max(1, pageSize)),
    queriedAt,
  }
}

function ngRatePercent(ngCount: number, total: number): number | null {
  if (total <= 0) return null
  return (ngCount / total) * 100
}

export function buildFaAnalysisResult(
  rows: FaLedgerRecord[],
  filters: FaFilters,
  groupBy: 'inspectionItem' | 'workshop',
  queriedAt = new Date().toISOString(),
): FaAnalysisResult {
  const matched = filterFaRows(rows, filters)
  const denominatorFilters: FaFilters = { ...filters, result: undefined }
  const denominatorRows = filterFaRows(rows, denominatorFilters)

  const ngCount = matched.filter((row) => isNgResult(row.result)).length
  const totalForRate = denominatorRows.length
  const groups: FaAnalysisGroup[] = []

  if (groupBy === 'inspectionItem') {
    const buckets = new Map<string, number>()
    for (const row of matched.filter((r) => isNgResult(r.result))) {
      const label = inspectionItemLabel(row.item)
      buckets.set(label, (buckets.get(label) ?? 0) + 1)
    }
    const sorted = [...buckets.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    for (const [label, count] of sorted) {
      const drill: FaFilters = {
        ...filters,
        inspectionItem: label === '未填写检验项' ? '' : label,
        result: 'NG',
      }
      groups.push({ kind: 'inspectionItem', label, filters: drill, ngCount: count })
    }
  } else {
    for (const workshop of FA_WORKSHOP_KEYS) {
      const scope = denominatorRows.filter((row) => normalizeFaWorkshopKey(row.dept) === workshop)
      const ngInScope = scope.filter((row) => isNgResult(row.result)).length
      const drill: FaFilters = { ...filters, workshopKey: workshop, result: undefined }
      groups.push({
        kind: 'workshop',
        label: workshop,
        filters: drill,
        ngCount: ngInScope,
        total: scope.length,
        ngRate: ngRatePercent(ngInScope, scope.length),
      })
    }
  }

  return {
    filters: cloneFilters(filters),
    queriedAt,
    total: matched.length,
    ngCount,
    ngRate: ngRatePercent(ngCount, totalForRate),
    rateTotal: totalForRate,
    groups,
  }
}
