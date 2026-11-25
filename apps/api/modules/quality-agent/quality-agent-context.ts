import type { AgentRunContext, FaFilters, FaWorkshopKey } from './quality-agent-contracts'

function shanghaiNow(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '0')
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '0')
  return { year, month }
}

function monthEndIso(year: number, month: number): string {
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function resolveAgentRunFilters(context: AgentRunContext): FaFilters | null {
  if (context.previousFilters?.startDate && context.previousFilters.endDate) {
    return {
      ...context.previousFilters,
      workshopKey: context.previousFilters.workshopKey ?? context.workshopKey,
    }
  }
  if (context.boardMonth >= 1 && context.boardMonth <= 12) {
    const { year } = shanghaiNow()
    const month = context.boardMonth
    return {
      startDate: `${year}-${String(month).padStart(2, '0')}-01`,
      endDate: monthEndIso(year, month),
      workshopKey: context.workshopKey,
    }
  }
  return null
}

export function contextWorkshopLabel(key: FaWorkshopKey | '全部'): string {
  return key === '全部' ? '全厂' : key
}