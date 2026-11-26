import type { ConversationMessage } from '@/api/agent-conversations'
import type { AgentFilters } from '@/api/quality-agent'

type ResultData = { filters: AgentFilters; total: number; page?: number; list?: unknown[]; groups?: { kind: string }[] }
type ToolProgress = { callId: string; tool: string; status: 'running' | 'completed' | 'failed' }

export function formatAgentScope(filters: AgentFilters): string {
  return [
    `${filters.startDate} 至 ${filters.endDate}`,
    filters.workshopKey === '全部' ? '全厂' : filters.workshopKey,
    filters.partNumber, filters.inspectionItem === '' ? '未填写检验项' : filters.inspectionItem, filters.stage, filters.result,
  ].filter(Boolean).join(' · ')
}

export function presentAgentTurn(messages: ConversationMessage[], finished = false) {
  let reply: ConversationMessage | undefined
  let failure: ConversationMessage | undefined
  const results = new Map<string, ConversationMessage>()
  const calls = new Map<string, ToolProgress>()
  for (const message of messages) {
    if (message.type === 'textDelta') {
      const text = (reply?.data as { text: string } | undefined)?.text ?? ''
      reply = { ...message, id: reply?.id ?? message.id, data: { text: text + (message.data as { text: string }).text } }
    } else if (message.type === 'runFailed') {
      failure = message
    } else if (message.type === 'toolProgress') {
      const progress = message.data as ToolProgress
      calls.set(progress.callId, progress)
    } else if (message.type === 'queryResult' || message.type === 'analysisResult') {
      const data = message.data as ResultData
      const { startDate, endDate, workshopKey, partNumber, inspectionItem, stage, result } = data.filters
      const key = JSON.stringify([message.type, startDate, endDate, workshopKey, partNumber, inspectionItem, stage, result, data.groups?.[0]?.kind])
      const previous = results.get(key)?.data as ResultData | undefined
      if (!previous || (data.page ?? 1) <= (previous.page ?? 1)) results.set(key, message)
    } else if (message.type === 'writePreview') {
      results.set((message.data as { id: string }).id, message)
    }
  }

  const activities = [...results.entries()].map(([id, message]) => {
    if (message.type === 'writePreview') return { id, label: '已生成填写预览' }
    const data = message.data as ResultData
    const action = message.type === 'queryResult' ? '查询明细' : '汇总分析'
    return { id, label: `${action} · ${formatAgentScope(data.filters)} · ${data.total} 条命中` }
  })
  const completedTools = new Set<string>([...results.values()].map((message) => (
    message.type === 'queryResult' ? '查询明细' : message.type === 'analysisResult' ? '汇总分析' : '生成填写预览'
  )))
  for (const call of calls.values()) {
    if (call.status === 'completed' && completedTools.has(call.tool)) continue
    const status = call.status === 'failed' ? '失败' : call.status === 'running' ? (finished ? '未完成' : '执行中') : '完成'
    activities.push({ id: call.callId, label: `${call.tool} · ${status}` })
  }
  return { reply, failure, results: [...results.values()], activities, currentTool: [...calls.values()].find((call) => call.status === 'running')?.tool }
}
