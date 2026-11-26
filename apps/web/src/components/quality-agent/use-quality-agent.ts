import { computed, inject, onScopeDispose, provide, reactive, ref, watch, type InjectionKey } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'

import {
  createAgentConversation, getAgentConversation, getCurrentAgentConversation,
  listAgentConversations, updateAgentConversation,
  type ConversationMessage, type ConversationRun, type ConversationSummary,
} from '@/api/agent-conversations'
import { createAgentRun, subscribeAgentRun, updateAgentWritePreview, type AgentFilters, type AgentSseEvent } from '@/api/quality-agent'
import { fetchLedgerRow } from '@/api/ledger'
import { buildFaAgentRouteQuery } from '@/views/fa/agent-ledger-filters'
import { authState } from '@/stores/auth'
import { useIpqcStore } from '@/stores/ipqc'
import type { WorkshopFilter } from '@/domain/ipqc/types'

export function applyRunEvent(run: ConversationRun, event: AgentSseEvent): void {
  if (event.id <= run.lastEventId) return
  run.lastEventId = event.id
  if (event.type === 'completed') {
    run.status = 'completed'
    return
  }
  if (event.type === 'runFailed') run.status = 'failed'
  const last = run.messages.at(-1)
  if (event.type === 'textDelta' && last?.type === 'textDelta') {
    last.data = { text: (last.data as { text: string }).text + (event.data as { text: string }).text }
    return
  }
  run.messages.push({ ...event, id: run.id + ':' + event.id })
}

export function mergeRunSnapshots(
  previous: ConversationRun[],
  snapshots: ConversationRun[],
  subscriptions: ReadonlyMap<string, AbortController>,
): ConversationRun[] {
  const runs = new Map(previous.map((run) => [run.id, run]))
  for (const snapshot of snapshots) {
    const live = runs.get(snapshot.id)
    if (!live || (live.lastEventId <= snapshot.lastEventId && !subscriptions.has(live.id))) {
      runs.set(snapshot.id, snapshot)
      continue
    }
    for (const message of snapshot.messages) {
      if (message.type !== 'writePreview') continue
      const matching = live.messages.find((item) => item.id === message.id)
      if (matching) matching.data = message.data
    }
  }
  return [...runs.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

type ConversationTab = ConversationSummary & {
  draft: string
  runs: ConversationRun[]
  page: number
  total: number
  loaded: boolean
  loading: boolean
  interrupted: boolean
  scrollTop: number | null
  pendingRequest?: { message: string; id: string }
}

function newRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export type QualityAgentApi = ReturnType<typeof createQualityAgent>
const qualityAgentKey: InjectionKey<QualityAgentApi> = Symbol('qualityAgent')

function createQualityAgent() {
  const route = useRoute()
  const router = useRouter()
  const store = useIpqcStore()
  const open = ref(false)
  const selectedId = ref('')
  const tabIds = ref<string[]>([])
  const conversations = reactive(new Map<string, ConversationTab>())
  const activeTab = computed(() => conversations.get(selectedId.value))
  const tabs = computed(() => tabIds.value.map((id) => conversations.get(id)!))
  const history = ref<ConversationSummary[]>([])
  const historyPage = ref(0)
  const historyTotal = ref(0)
  const historyLoading = ref(false)
  const restoring = ref(false)
  const restored = ref(false)
  const creating = ref(false)
  const submitting = ref(false)
  const previewBusy = ref<string | null>(null)
  const subscriptions = new Map<string, AbortController>()
  const pendingReferences = new Map<string, Promise<boolean>>()
  const running = computed(() => [...conversations.values()].some((tab) => (
    !tab.interrupted && tab.runs.some((run) => run.status === 'running')
  )))
  const messages = computed<ConversationMessage[]>(() => activeTab.value?.runs.flatMap((run) => [
    { id: run.id + ':user', type: 'user', data: { text: run.message } }, ...run.messages,
  ]) ?? [])
  const scopeLabel = computed(() => {
    const workshop = store.workshop === '全部' ? '全厂' : store.workshop
    return String(route.meta.title ?? route.name) + ' · ' + workshop
      + ' · ' + (store.boardMonth ? store.boardMonth + ' 月' : '累计')
  })

  let generation = 0
  let selection = Promise.resolve()
  let selectionRequest = 0

  function resetSession(): void {
    generation++
    selectionRequest++
    for (const controller of subscriptions.values()) controller.abort()
    subscriptions.clear()
    pendingReferences.clear()
    conversations.clear()
    selectedId.value = ''
    tabIds.value = []
    history.value = []
    historyPage.value = 0
    historyTotal.value = 0
    historyLoading.value = false
    restoring.value = false
    restored.value = false
    creating.value = false
    submitting.value = false
    previewBusy.value = null
    selection = Promise.resolve()
  }

  watch(() => authState.user?.id, resetSession, { flush: 'sync' })
  onScopeDispose(resetSession)

  function openTab(summary: ConversationSummary): ConversationTab {
    if (!conversations.has(summary.id)) {
      conversations.set(summary.id, {
        ...summary, draft: '', runs: [], page: 0, total: 0, loaded: false, loading: false,
        interrupted: false, scrollTop: null,
      })
    }
    if (!tabIds.value.includes(summary.id)) tabIds.value.push(summary.id)
    selectedId.value = summary.id
    return conversations.get(summary.id)!
  }

  async function stream(tab: ConversationTab, run: ConversationRun): Promise<void> {
    if (subscriptions.has(run.id)) return
    const controller = new AbortController()
    subscriptions.set(run.id, controller)
    tab.interrupted = false
    try {
      await subscribeAgentRun(run.id, controller.signal, (event) => {
        if (!controller.signal.aborted) applyRunEvent(run, event)
      }, run.lastEventId)
    } catch {
      if (!controller.signal.aborted) tab.interrupted = true
    } finally {
      if (subscriptions.get(run.id) === controller) subscriptions.delete(run.id)
    }
  }

  async function loadConversation(tab: ConversationTab, older = false): Promise<void> {
    if (tab.loading || (older && tab.runs.length >= tab.total)) return
    const currentGeneration = generation
    tab.loading = true
    try {
      const detail = await getAgentConversation(tab.id, older ? tab.page + 1 : 1)
      if (generation !== currentGeneration) return
      tab.title = detail.title
      const overlaps = detail.runs.list.some((snapshot) => tab.runs.some((run) => run.id === snapshot.id))
      tab.runs = mergeRunSnapshots(tab.runs, detail.runs.list, subscriptions)
      tab.page = older || !overlaps ? detail.runs.page : Math.max(tab.page, detail.runs.page)
      tab.total = Math.max(detail.runs.total, tab.runs.length)
      tab.loaded = true
      tab.interrupted = false
      const active = tab.runs.find((run) => run.id === detail.activeRunId && run.status === 'running')
      if (active) void stream(tab, active)
    } catch {
      // JSON 请求错误由 request 反馈，可以从面板重新加载。
    } finally {
      tab.loading = false
    }
  }

  async function restore(force = false): Promise<void> {
    if (restoring.value || (!force && restored.value) || !authState.user) return
    const currentGeneration = generation
    const requestId = ++selectionRequest
    restoring.value = true
    try {
      const { conversation } = await getCurrentAgentConversation()
      if (currentGeneration !== generation || requestId !== selectionRequest) return
      restored.value = true
      if (conversation) await loadConversation(openTab(conversation))
    } catch {
      // 保留恢复入口，允许再次请求。
    } finally {
      if (currentGeneration === generation) restoring.value = false
    }
  }

  watch([open, () => authState.user?.id], ([isOpen]) => {
    if (isOpen) {
      if (activeTab.value) void loadConversation(activeTab.value)
      else void restore()
    }
  })

  async function loadHistory(older = false): Promise<void> {
    if (historyLoading.value || (older && history.value.length >= historyTotal.value)) return
    const currentGeneration = generation
    historyLoading.value = true
    try {
      const result = await listAgentConversations(older ? historyPage.value + 1 : 1)
      if (currentGeneration !== generation) return
      const items = new Map((older ? history.value : []).map((item) => [item.id, item]))
      for (const item of result.list) items.set(item.id, item)
      history.value = [...items.values()]
      historyPage.value = result.page
      historyTotal.value = result.total
    } catch {
      // 保留当前列表，允许再次请求。
    } finally {
      if (currentGeneration === generation) historyLoading.value = false
    }
  }

  function selectConversation(summary: ConversationSummary): void {
    const currentGeneration = generation
    selectionRequest++
    restored.value = true
    const tab = openTab(summary)
    selection = selection.catch(() => {}).then(async () => {
      if (generation === currentGeneration) await updateAgentConversation(tab.id, { selected: true })
    }).catch(() => {})
    if (!tab.loaded || tab.interrupted || !tab.runs.some((run) => subscriptions.has(run.id))) {
      void loadConversation(tab)
    }
  }

  async function createConversation(): Promise<void> {
    if (creating.value) return
    const currentGeneration = generation
    const requestId = ++selectionRequest
    creating.value = true
    try {
      await selection
      if (currentGeneration !== generation) return
      const summary = await createAgentConversation()
      if (currentGeneration !== generation) return
      history.value = [summary, ...history.value.filter((item) => item.id !== summary.id)]
      if (requestId !== selectionRequest && activeTab.value) {
        selectConversation(activeTab.value)
        return
      }
      const tab = openTab(summary)
      tab.loaded = true
      tab.page = 1
      restored.value = true
    } catch {
      // request 已反馈。
    } finally {
      if (currentGeneration === generation) creating.value = false
    }
  }

  function closeConversation(id: string): void {
    const index = tabIds.value.indexOf(id)
    if (index < 0) return
    tabIds.value.splice(index, 1)
    if (selectedId.value !== id) return
    const next = conversations.get(tabIds.value[Math.min(index, tabIds.value.length - 1)] ?? '')
    if (next) {
      selectConversation(next)
      return
    }
    selectedId.value = ''
    const closeGeneration = generation
    void listAgentConversations(1, 2).then(({ list }) => {
      const fallback = list.find((item) => item.id !== id)
      if (!selectedId.value && authState.user && generation === closeGeneration && fallback) selectConversation(fallback)
    }).catch(() => {})
  }

  function setDraft(id: string, text: string): void {
    const tab = conversations.get(id)
    if (tab) tab.draft = text
  }

  async function sendMessage(text: string): Promise<boolean> {
    const tab = activeTab.value
    const message = text.trim()
    if (!tab || !message || running.value || submitting.value || tab.loading) return false
    const currentGeneration = generation
    const context = { routeName: String(route.name ?? ''), workshopKey: store.workshop, boardMonth: store.boardMonth }
    const pending = tab.pendingRequest?.message === message ? tab.pendingRequest : { id: newRequestId(), message }
    tab.pendingRequest = pending
    submitting.value = true
    try {
      const reference = pendingReferences.get(tab.id)
      if (reference && !await reference) return false
      if (generation !== currentGeneration) return false
      const { id } = await createAgentRun({
        conversationId: tab.id,
        clientRequestId: pending.id,
        message,
        context,
      })
      if (generation !== currentGeneration) return false
      tab.pendingRequest = undefined
      if (tab.draft.trim() === message) tab.draft = ''
      const previous = tab.runs.find((item) => item.id === id)
      if (!previous) {
        if (!tab.total) tab.title = Array.from(message.replace(/\s+/g, ' ')).slice(0, 48).join('')
        tab.runs.push({ id, message, createdAt: new Date().toISOString(), status: 'running', lastEventId: 0, messages: [] })
        tab.total++
      }
      const run = tab.runs.find((item) => item.id === id)!
      if (run.status === 'running') void stream(tab, run)
      return true
    } catch {
      return false
    } finally {
      if (generation === currentGeneration) submitting.value = false
    }
  }

  async function decidePreview(previewId: string, decision: 'confirm' | 'cancel', rowId?: string): Promise<void> {
    if (previewBusy.value) return
    const tab = activeTab.value
    const currentGeneration = generation
    previewBusy.value = previewId
    try {
      await updateAgentWritePreview(previewId, decision)
      if (currentGeneration !== generation) return
      for (const tab of conversations.values()) {
        for (const run of tab.runs) {
          for (const message of run.messages) {
            if (message.type !== 'writePreview') continue
            const data = message.data as { id: string; status?: string }
            if (data.id === previewId) data.status = decision === 'confirm' ? 'confirmed' : 'cancelled'
          }
        }
      }
      if (decision === 'confirm' && rowId) {
        const row = await fetchLedgerRow('fa', rowId)
        if (currentGeneration !== generation) return
        const target = store.db.fa.find((entry) => String((entry as { id?: string }).id ?? '') === rowId)
        if (target) {
          Object.assign(target, { action: row.action })
          store.persist()
        }
      }
      ElMessage.success(decision === 'confirm' ? '对策已保存' : '已取消预览')
    } catch {
      if (currentGeneration === generation && tab) void loadConversation(tab)
    } finally {
      if (currentGeneration === generation) previewBusy.value = null
    }
  }

  function openFaDetail(filters: AgentFilters, rowId?: string): void {
    void router.push({
      name: 'fa',
      query: buildFaAgentRouteQuery({
        ws: (filters.workshopKey || '全部') as WorkshopFilter,
        dateFrom: filters.startDate, dateTo: filters.endDate, partNumber: filters.partNumber,
        inspectionItem: filters.inspectionItem, stage: filters.stage, result: filters.result, rowId,
      }),
    })
  }

  async function referenceRow(rowId: string): Promise<void> {
    const tab = activeTab.value
    if (!tab) return
    const currentGeneration = generation
    const previous = pendingReferences.get(tab.id) ?? Promise.resolve(true)
    const update = previous.then(async () => {
      if (currentGeneration !== generation) return false
      await updateAgentConversation(tab.id, { referencedRowId: rowId })
      if (currentGeneration !== generation) return false
      ElMessage.success('已引用记录，可在下一轮填写对策')
      return true
    }).catch(() => false)
    pendingReferences.set(tab.id, update)
    try {
      await update
    } finally {
      if (pendingReferences.get(tab.id) === update) pendingReferences.delete(tab.id)
    }
  }

  return {
    open, tabs, activeTab, scopeLabel, messages, history, historyTotal, historyLoading, restoring, restored, creating,
    submitting, running, previewBusy, restore, loadHistory, loadConversation, createConversation, selectConversation,
    closeConversation, setDraft, sendMessage, decidePreview, openFaDetail, referenceRow,
  }
}

export function provideQualityAgent(): QualityAgentApi {
  const agent = createQualityAgent()
  provide(qualityAgentKey, agent)
  return agent
}

export function useQualityAgent(): QualityAgentApi {
  return inject(qualityAgentKey, null) ?? createQualityAgent()
}
