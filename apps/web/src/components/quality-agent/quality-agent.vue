<template>
  <aside class="quality-agent" :class="{ 'is-resizing': resizing }"
    :style="{ width: panelSize, minWidth: panelSize }" aria-label="质量助手">
    <div class="quality-agent__resize" role="separator" aria-orientation="vertical"
      aria-label="调整助手宽度" title="拖动调整宽度" @pointerdown="onResizeStart" />

    <header class="quality-agent__head">
      <div class="quality-agent__heading">
        <strong>质量助手</strong>
        <p>{{ scopeLabel }}</p>
      </div>
      <div class="quality-agent__tools">
        <el-popover v-model:visible="historyOpen" trigger="click" placement="bottom-end" :width="300"
          @show="loadHistory()" @hide="historyOpen = false">
          <template #reference>
            <button type="button" class="quality-agent__icon" title="历史会话" aria-label="历史会话"
              :aria-expanded="historyOpen">
              <el-icon :size="17"><Clock /></el-icon>
            </button>
          </template>
          <div class="quality-agent__history" @keydown.esc.stop="historyOpen = false">
            <strong>历史会话</strong>
            <p v-if="!history.length" role="status">{{ historyLoading ? '正在加载…' : '暂无历史会话' }}</p>
            <Conversations v-else :items="history" row-key="id" label-key="title" :active="activeTab?.id"
              :show-built-in-menu="false" @change="onHistorySelect">
              <template #label="{ item }">
                <button type="button" class="quality-agent__history-label" @click.stop="onHistorySelect(item)">
                  {{ item.title }}
                </button>
              </template>
            </Conversations>
            <el-button v-if="history.length < historyTotal" text :loading="historyLoading" @click="loadHistory(true)">
              加载更多会话
            </el-button>
          </div>
        </el-popover>
        <button type="button" class="quality-agent__icon" title="新建对话" aria-label="新建对话"
          :disabled="creating" @click="onCreateConversation">
          <el-icon :size="17"><Plus /></el-icon>
        </button>
        <button type="button" class="quality-agent__icon" title="收起" aria-label="收起助手" @click="onPanelClose">
          <el-icon :size="16"><Close /></el-icon>
        </button>
      </div>
    </header>

    <nav v-if="tabs.length" ref="tabStrip" class="quality-agent__tabs" aria-label="已打开的会话">
      <div v-for="tab in tabs" :key="tab.id" class="quality-agent__tab" :class="{ 'is-active': activeTab?.id === tab.id }">
        <button type="button" class="quality-agent__tab-select" :title="tab.title"
          :aria-current="activeTab?.id === tab.id ? 'true' : undefined" @click="onTabSelect(tab)">
          {{ tab.title }}
        </button>
        <button type="button" class="quality-agent__tab-close" :title="'关闭 ' + tab.title"
          :aria-label="'关闭 ' + tab.title" @click="onCloseTab(tab.id)">
          <el-icon><Close /></el-icon>
        </button>
      </div>
    </nav>

    <div v-if="!activeTab" class="quality-agent__empty">
      <p v-if="restoring" role="status">正在恢复上次会话…</p>
      <template v-else-if="restored">
        <p>询问首件查数、NG 分析或对策填写</p>
        <el-button type="primary" :loading="creating" @click="createConversation">新建对话</el-button>
      </template>
      <el-button v-else @click="restore(true)">重新加载会话</el-button>
    </div>
    <template v-else>
      <div v-if="activeTab.interrupted" class="quality-agent__notice" role="status">
        <span>连接中断，已保留当前回复。</span>
        <el-button link type="primary" @click="loadConversation(activeTab)">重新连接</el-button>
      </div>
      <div ref="messageViewport" class="quality-agent__viewport" aria-label="对话消息" @scroll.passive="onScroll">
        <div ref="messageContent" class="quality-agent__messages">
          <el-button v-if="activeTab.runs.length < activeTab.total" text :loading="activeTab.loading" @click="loadOlder">
            加载更早消息
          </el-button>
          <p v-if="activeTab.loading && !messages.length" class="quality-agent__hint" role="status">正在加载消息…</p>
          <el-button v-else-if="!activeTab.loaded" text @click="loadConversation(activeTab)">重新加载消息</el-button>
          <p v-else-if="!messages.length" class="quality-agent__hint">描述要查的记录、分析范围或对策内容</p>
          <QualityAgentMessage v-for="item in messages" :key="item.id" :item="item" />
          <p v-if="activeRunning && !activeTab.interrupted" class="quality-agent__hint quality-agent__generating" role="status">
            <span /> 正在生成…
          </p>
        </div>
      </div>
      <footer class="quality-agent__composer" @input="onDraftChange" @keydown.capture="preserveComposition">
        <EditorSender :key="activeTab.id" ref="editor" placeholder="输入消息，Shift + Enter 换行"
          :max-length="8000" :clearable="false" @change="onDraftChange" @submit="onSubmit">
          <template #action-list>
            <el-button type="primary" size="small" :disabled="sendDisabled" :loading="submitting" @click="submitDraft">
              发送
            </el-button>
          </template>
        </EditorSender>
        <small v-if="running && !activeRunning" class="quality-agent__composer-status">另一会话正在生成回复</small>
      </footer>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Clock, Close, Plus } from '@element-plus/icons-vue'
import { Conversations, EditorSender } from 'vue-element-plus-x'
import '../../../node_modules/vue-element-plus-x/dist/style.css'

import type { ConversationSummary } from '@/api/agent-conversations'
import { useAgentPanelWidth } from '@/composables/use-agent-panel-width'
import QualityAgentMessage from './quality-agent-message.vue'
import { useQualityAgent } from './use-quality-agent'

const emit = defineEmits<{ close: [] }>()
const { width: panelWidth, setWidth, clamp } = useAgentPanelWidth()
const panelSize = computed(() => panelWidth.value + 'px')
const resizing = ref(false)
let resizeStartX = 0
let resizeStartWidth = 0

function onResizePointerMove(event: PointerEvent): void {
  setWidth(clamp(resizeStartWidth + resizeStartX - event.clientX))
}

function stopResize(): void {
  if (!resizing.value) return
  resizing.value = false
  window.removeEventListener('pointermove', onResizePointerMove)
  window.removeEventListener('pointerup', stopResize)
  window.removeEventListener('pointercancel', stopResize)
  document.body.style.removeProperty('cursor')
  document.body.style.removeProperty('user-select')
}

function onResizeStart(event: PointerEvent): void {
  if (event.button !== 0) return
  resizing.value = true
  resizeStartX = event.clientX
  resizeStartWidth = panelWidth.value
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onResizePointerMove)
  window.addEventListener('pointerup', stopResize)
  window.addEventListener('pointercancel', stopResize)
  event.preventDefault()
}

const {
  tabs, activeTab, scopeLabel, messages, history, historyTotal, historyLoading, restoring, restored,
  creating, submitting, running, restore, loadHistory, loadConversation, createConversation,
  selectConversation, closeConversation, setDraft, sendMessage,
} = useQualityAgent()

const historyOpen = ref(false)
const editor = ref<InstanceType<typeof EditorSender>>()
const tabStrip = ref<HTMLElement>()
const messageViewport = ref<HTMLElement>()
const messageContent = ref<HTMLElement>()
const activeRunning = computed(() => activeTab.value?.runs.some((run) => run.status === 'running'))
const sendDisabled = computed(() => running.value || submitting.value || !activeTab.value?.loaded || !activeTab.value.draft.trim())
let following = true
let observer: ResizeObserver | undefined

function onHistorySelect(item: unknown): void {
  const id = (item as { id?: string }).id
  const summary: ConversationSummary | undefined = history.value.find((entry) => entry.id === id)
  if (!summary) return
  historyOpen.value = false
  onTabSelect(summary)
}

function onDraftChange(): void {
  const tab = activeTab.value
  if (tab && editor.value) setDraft(tab.id, editor.value.getCurrentValue().text)
}

function onTabSelect(tab: ConversationSummary): void {
  onDraftChange()
  selectConversation(tab)
}

function onCreateConversation(): void {
  onDraftChange()
  void createConversation()
}

function onCloseTab(id: string): void {
  onDraftChange()
  closeConversation(id)
}

function onPanelClose(): void {
  onDraftChange()
  emit('close')
}

async function onSubmit(payload: { text: string }): Promise<void> {
  const id = activeTab.value?.id
  if (sendDisabled.value || !id) return
  const submitted = await sendMessage(payload.text)
  if (submitted && activeTab.value?.id === id && !activeTab.value.draft) editor.value?.clear()
}

function submitDraft(): void {
  if (editor.value) void onSubmit(editor.value.getCurrentValue())
}

function preserveComposition(event: KeyboardEvent): void {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.stopPropagation()
}

function onScroll(): void {
  const area = messageViewport.value
  if (!area || !activeTab.value) return
  following = area.scrollHeight - area.clientHeight - area.scrollTop < 48
  activeTab.value.scrollTop = following ? null : area.scrollTop
}

function scrollToLatest(): void {
  const area = messageViewport.value
  if (area && following) area.scrollTop = area.scrollHeight
}

async function loadOlder(): Promise<void> {
  const area = messageViewport.value
  const tab = activeTab.value
  if (!area || !tab) return
  const before = area.scrollHeight - area.scrollTop
  following = false
  await loadConversation(tab, true)
  await nextTick()
  if (activeTab.value?.id === tab.id) area.scrollTop = area.scrollHeight - before
}

watch(editor, async (instance) => {
  const draft = activeTab.value?.draft
  if (!instance || !draft) return
  await nextTick()
  if (editor.value !== instance) return
  const focused = document.activeElement
  instance.setMixTags(draft.split(/\r?\n/).map((line) => [{ type: 'gridInput', value: line }]))
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
}, { flush: 'post' })

watch(() => activeTab.value?.id, async (id) => {
  const scrollTop = activeTab.value?.scrollTop ?? null
  following = scrollTop === null
  await nextTick()
  if (activeTab.value?.id !== id) return
  tabStrip.value?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  if (scrollTop === null) scrollToLatest()
  else if (messageViewport.value) messageViewport.value.scrollTop = scrollTop
}, { immediate: true })

watch(messageContent, (content) => {
  observer?.disconnect()
  if (!content) return
  observer = new ResizeObserver(scrollToLatest)
  observer.observe(content)
})

onBeforeUnmount(() => {
  stopResize()
  observer?.disconnect()
})
</script>

<style scoped>
.quality-agent { position: relative; flex: none; border-left: 1px solid var(--el-border-color-light); background: #fff; display: flex; flex-direction: column; height: 100%; min-height: 0; }
.quality-agent__resize { position: absolute; inset: 0 auto 0 -3px; z-index: 2; width: 6px; cursor: col-resize; touch-action: none; }
.quality-agent__resize:hover, .is-resizing .quality-agent__resize { background: linear-gradient(90deg, transparent 2px, var(--el-color-primary) 2px 4px, transparent 4px); }
.quality-agent__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 14px 14px 12px; border-bottom: 1px solid var(--el-border-color-lighter); }
.quality-agent__heading { min-width: 0; }
.quality-agent__heading p { margin: 4px 0 0; font-size: 12px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
.quality-agent__tools { display: flex; gap: 4px; }
.quality-agent__icon, .quality-agent__tab-close { display: inline-grid; place-items: center; border: 0; color: var(--el-text-color-regular); background: transparent; cursor: pointer; }
.quality-agent__icon { width: 30px; height: 30px; border-radius: 6px; }
.quality-agent__icon:hover, .quality-agent__tab-close:hover { color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.quality-agent__icon:disabled { opacity: .5; cursor: wait; }
.quality-agent__history { display: flex; flex-direction: column; gap: 8px; }
.quality-agent__history p { margin: 4px 0 0; color: var(--el-text-color-secondary); }
.quality-agent__history :deep(.el-conversations) { max-height: 340px; overflow: auto; }
.quality-agent__history-label { display: block; width: 100%; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.quality-agent__tabs { display: flex; gap: 5px; overflow-x: auto; flex: none; padding: 7px 10px 5px; background: #f7f9fc; border-bottom: 1px solid var(--el-border-color-lighter); scrollbar-width: thin; }
.quality-agent__tab { display: flex; align-items: center; flex: 0 0 auto; max-width: 168px; min-width: 0; border: 1px solid transparent; border-radius: 7px; }
.quality-agent__tab.is-active { background: #fff; border-color: var(--el-color-primary-light-7); color: var(--el-color-primary); }
.quality-agent__tab-select { padding: 5px 7px; border: 0; background: transparent; color: inherit; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quality-agent__tab-close { margin-right: 3px; width: 20px; height: 20px; border-radius: 4px; flex: none; }
.quality-agent__viewport { min-height: 0; flex: 1; overflow-y: auto; overflow-anchor: none; }
.quality-agent__messages { display: flex; flex-direction: column; gap: 13px; min-width: 0; padding: 13px 14px 18px; }
.quality-agent__empty { flex: 1; min-height: 0; display: grid; align-content: center; justify-items: center; padding: 16px; text-align: center; }
.quality-agent__empty p, .quality-agent__hint, .quality-agent__composer-status { color: var(--el-text-color-secondary); font-size: 13px; }
.quality-agent__hint { margin: 8px 0; text-align: center; }
.quality-agent__generating { display: flex; justify-content: flex-start; align-items: center; gap: 7px; }
.quality-agent__generating span { background: var(--el-color-primary); border-radius: 50%; width: 7px; height: 7px; }
.quality-agent__notice { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 8px 12px 0; padding: 5px 8px; color: var(--el-color-warning-dark-2); background: var(--el-color-warning-light-9); border-radius: 6px; font-size: 12px; }
.quality-agent__composer { border-top: 1px solid var(--el-border-color-lighter); padding: 9px 12px 11px; }
.quality-agent__composer-status { display: inline-block; margin-top: 4px; }
</style>
