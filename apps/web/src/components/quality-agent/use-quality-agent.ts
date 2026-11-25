import { type InjectionKey, computed, inject, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'

import {
  createAgentRun,
  subscribeAgentRun,
  updateAgentWritePreview,
  type AgentRunContext,
  type AgentSseEvent,
} from '@/api/quality-agent'
import { fetchLedgerRow } from '@/api/ledger'
import { buildFaAgentRouteQuery } from '@/views/fa/agent-ledger-filters'
import { useIpqcStore } from '@/stores/ipqc'
import type { WorkshopFilter } from '@/domain/ipqc/types'

export type AgentMessage =
  | { id: string; role: 'user' | 'assistant'; kind: 'text'; text: string; partial?: boolean }
  | { id: string; role: 'assistant'; kind: 'query'; data: unknown }
  | { id: string; role: 'assistant'; kind: 'analysis'; data: unknown }
  | { id: string; role: 'assistant'; kind: 'preview'; data: unknown }

let messageSeq = 0

function nextId(): string {
  messageSeq += 1
  return `m-${messageSeq}`
}

export type QualityAgentApi = ReturnType<typeof createQualityAgent>

export const qualityAgentKey: InjectionKey<QualityAgentApi> = Symbol('qualityAgent')

function createQualityAgent() {
  const route = useRoute()
  const router = useRouter()
  const store = useIpqcStore()

  const open = ref(false)
  const sending = ref(false)
  const streamInterrupted = ref(false)
  const messages = shallowRef<AgentMessage[]>([])
  const roundFilters = ref<AgentRunContext['previousFilters'] | null>(null)
  const referencedRowId = ref<string | undefined>()

  const abortRef = ref<AbortController | null>(null)
  const activeRunId = ref<string | null>(null)

  const scopeLabel = computed(() => {
    const ws = store.workshop === '全部' ? '全厂' : store.workshop
    const month = store.boardMonth ? `${store.boardMonth} 月` : '累计'
    return `${String(route.meta.title ?? route.name)} · ${ws} · ${month}`
  })

  function resetSession(): void {
    abortRef.value?.abort()
    abortRef.value = null
    activeRunId.value = null
    messages.value = []
    roundFilters.value = null
    referencedRowId.value = undefined
    streamInterrupted.value = false
  }

  watch(
    () => route.fullPath,
    () => {
      /* 切换路由保留对话，仅更新下一轮默认范围 */
    },
  )

  function buildContext(): AgentRunContext {
    return {
      routeName: String(route.name ?? ''),
      workshopKey: store.workshop,
      boardMonth: store.boardMonth,
      referencedRowId: referencedRowId.value,
      previousFilters: roundFilters.value ?? undefined,
    }
  }

  function appendAssistantText(delta: string, partial: boolean): void {
    const list = [...messages.value]
    const last = list[list.length - 1]
    if (last?.role === 'assistant' && last.kind === 'text' && last.partial) {
      list[list.length - 1] = { ...last, text: last.text + delta, partial }
    } else {
      list.push({ id: nextId(), role: 'assistant', kind: 'text', text: delta, partial })
    }
    messages.value = list
  }

  function finalizeAssistantText(): void {
    const list = [...messages.value]
    const last = list[list.length - 1]
    if (last?.role === 'assistant' && last.kind === 'text' && last.partial) {
      list[list.length - 1] = { ...last, partial: false }
      messages.value = list
    }
  }

  function pushStructured(event: AgentSseEvent): void {
    if (event.type === 'queryResult') {
      const data = event.data as { filters?: AgentRunContext['previousFilters'] }
      if (data.filters) roundFilters.value = data.filters
      messages.value = [
        ...messages.value,
        { id: nextId(), role: 'assistant', kind: 'query', data: event.data },
      ]
      return
    }
    if (event.type === 'analysisResult') {
      const data = event.data as { filters?: AgentRunContext['previousFilters'] }
      if (data.filters) roundFilters.value = data.filters
      messages.value = [
        ...messages.value,
        { id: nextId(), role: 'assistant', kind: 'analysis', data: event.data },
      ]
      return
    }
    if (event.type === 'writePreview') {
      messages.value = [
        ...messages.value,
        { id: nextId(), role: 'assistant', kind: 'preview', data: event.data },
      ]
    }
  }

  async function sendMessage(text: string): Promise<void> {
    const message = text.trim()
    if (!message || sending.value) return
    sending.value = true
    streamInterrupted.value = false
    abortRef.value?.abort()
    const ac = new AbortController()
    abortRef.value = ac

    messages.value = [...messages.value, { id: nextId(), role: 'user', kind: 'text', text: message }]

    const history = messages.value
      .filter((m) => m.kind === 'text')
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.kind === 'text' ? m.text : '' }))

    try {
      const { id } = await createAgentRun({
        message,
        context: buildContext(),
        history,
      })
      activeRunId.value = id

      await subscribeAgentRun(id, ac.signal, (event) => {
        if (event.type === 'textDelta') {
          const data = event.data as { text?: string }
          appendAssistantText(String(data.text ?? ''), true)
          return
        }
        if (event.type === 'completed') {
          finalizeAssistantText()
          return
        }
        if (event.type === 'runFailed') {
          const data = event.data as { message?: string }
          const failText = data.message ?? '助手执行失败'
          ElMessage.error(failText)
          messages.value = [
            ...messages.value,
            { id: nextId(), role: 'assistant', kind: 'text', text: failText },
          ]
          finalizeAssistantText()
          return
        }
        pushStructured(event)
      })
      finalizeAssistantText()
    } catch (error) {
      if (!ac.signal.aborted) {
        streamInterrupted.value = true
        ElMessage.warning(error instanceof Error ? error.message : '助手连接中断')
      }
    } finally {
      sending.value = false
    }
  }

  async function confirmPreview(previewId: string, rowId: string): Promise<void> {
    if (sending.value) return
    sending.value = true
    try {
      await updateAgentWritePreview(previewId, 'confirm')
      const row = await fetchLedgerRow('fa', rowId)
      const list = store.db.fa
      const idx = list.findIndex((r) => String((r as { id?: string }).id ?? '') === rowId)
      if (idx >= 0) {
        Object.assign(list[idx] as Record<string, unknown>, row)
        store.persist()
      }
      ElMessage.success('对策已保存')
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '确认失败')
    } finally {
      sending.value = false
    }
  }

  async function cancelPreview(previewId: string): Promise<void> {
    try {
      await updateAgentWritePreview(previewId, 'cancel')
      ElMessage.success('已取消预览')
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '取消失败')
    }
  }

  function openFaDetail(filters: {
    startDate: string
    endDate: string
    workshopKey: string
    partNumber?: string
    inspectionItem?: string
    stage?: string
    result?: 'OK' | 'NG'
  }, rowId?: string): void {
    const ws = (filters.workshopKey || '全部') as WorkshopFilter
    void router.push({
      name: 'fa',
      query: buildFaAgentRouteQuery({
        ws,
        dateFrom: filters.startDate,
        dateTo: filters.endDate,
        partNumber: filters.partNumber,
        inspectionItem: filters.inspectionItem,
        stage: filters.stage,
        result: filters.result,
        rowId,
      }),
    })
  }

  function referenceRow(rowId: string): void {
    referencedRowId.value = rowId
    ElMessage.success('已引用记录，可在下一轮填写对策')
  }

  return {
    open,
    sending,
    streamInterrupted,
    messages,
    scopeLabel,
    resetSession,
    sendMessage,
    confirmPreview,
    cancelPreview,
    openFaDetail,
    referenceRow,
  }
}

export function provideQualityAgent(): QualityAgentApi {
  const api = createQualityAgent()
  provide(qualityAgentKey, api)
  return api
}

export function useQualityAgent(): QualityAgentApi {
  const injected = inject(qualityAgentKey, null)
  if (injected) return injected
  return createQualityAgent()
}