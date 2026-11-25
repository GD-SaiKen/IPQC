<template>
  <aside class="quality-agent" aria-label="质量助手">
    <header class="quality-agent__head">
      <div>
        <strong>质量助手</strong>
        <p class="quality-agent__scope">{{ scopeLabel }}</p>
      </div>
      <el-button text type="primary" @click="emit('close')">收起</el-button>
    </header>

    <el-alert
      v-if="streamInterrupted"
      type="warning"
      :closable="false"
      show-icon
      title="连接中断，已保留当前内容，可重试发送。"
      class="quality-agent__alert"
    />

    <div v-if="messages.length === 0" class="quality-agent__empty">询问首件查数、NG 分析或对策填写</div>

    <div class="quality-agent__messages">
      <article
        v-for="item in messages"
        :key="item.id"
        class="quality-agent__msg"
        :class="`is-${item.role}`"
      >
        <template v-if="item.kind === 'text'">
          <p>{{ item.text }}</p>
        </template>
        <template v-else-if="item.kind === 'query'">
          <p class="quality-agent__card-title">查询结果</p>
          <el-button
            v-if="queryFilters(item)"
            type="primary"
            link
            @click="openFaDetail(queryFilters(item)!)"
          >
            查看明细
          </el-button>
        </template>
        <template v-else-if="item.kind === 'analysis'">
          <p class="quality-agent__card-title">分析结果</p>
          <el-button
            v-if="queryFilters(item)"
            type="primary"
            link
            @click="openFaDetail(queryFilters(item)!)"
          >
            查看明细
          </el-button>
        </template>
        <template v-else-if="item.kind === 'preview'">
          <p class="quality-agent__card-title">待确认填写</p>
          <p class="quality-agent__preview">
            {{ previewBefore(item) }} → {{ previewAfter(item) }}
          </p>
          <div class="quality-agent__actions">
            <el-button type="primary" size="small" :loading="sending" @click="confirmFromPreview(item)">
              确认填写
            </el-button>
            <el-button size="small" @click="cancelFromPreview(item)">取消</el-button>
            <el-button link type="primary" @click="referenceFromPreview(item)">引用此记录</el-button>
          </div>
        </template>
      </article>
    </div>

    <footer class="quality-agent__composer">
      <el-input
        v-model="draft"
        type="textarea"
        :rows="3"
        resize="none"
        placeholder="描述要查的记录、分析范围或对策内容…"
        @keydown.enter.exact.prevent="submit"
      />
      <el-button type="primary" :loading="sending" @click="submit">发送</el-button>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { ref } from 'vue'

import { useQualityAgent, type AgentMessage } from './use-quality-agent'

const emit = defineEmits<{ close: [] }>()

const {
  messages,
  scopeLabel,
  sending,
  streamInterrupted,
  sendMessage,
  confirmPreview,
  cancelPreview,
  openFaDetail,
  referenceRow,
} = useQualityAgent()

const draft = ref('')

function submit(): void {
  const text = draft.value
  draft.value = ''
  void sendMessage(text)
}

type FiltersShape = {
  startDate: string
  endDate: string
  workshopKey: string
  partNumber?: string
  inspectionItem?: string
  stage?: string
  result?: 'OK' | 'NG'
}

function queryFilters(item: AgentMessage): FiltersShape | null {
  if (item.kind !== 'query' && item.kind !== 'analysis') return null
  const data = item.data as { filters?: FiltersShape }
  return data.filters ?? null
}

function previewPayload(item: AgentMessage): {
  id: string
  row: { id: string }
  before: { action: string }
  after: { action: string }
} | null {
  if (item.kind !== 'preview') return null
  return item.data as {
    id: string
    row: { id: string }
    before: { action: string }
    after: { action: string }
  }
}

function previewBefore(item: AgentMessage): string {
  return previewPayload(item)?.before.action ?? '—'
}

function previewAfter(item: AgentMessage): string {
  return previewPayload(item)?.after.action ?? '—'
}

function confirmFromPreview(item: AgentMessage): void {
  const payload = previewPayload(item)
  if (!payload) return
  void confirmPreview(payload.id, payload.row.id)
}

function cancelFromPreview(item: AgentMessage): void {
  const payload = previewPayload(item)
  if (!payload) return
  void cancelPreview(payload.id)
}

function referenceFromPreview(item: AgentMessage): void {
  const payload = previewPayload(item)
  if (!payload) return
  referenceRow(payload.row.id)
}
</script>

<style scoped>
.quality-agent {
  width: 360px;
  min-width: 360px;
  border-left: 1px solid var(--el-border-color-light);
  background: #fff;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.quality-agent__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.quality-agent__scope {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.quality-agent__alert {
  margin: 8px 12px 0;
}

.quality-agent__empty {
  flex: 1;
  display: grid;
  place-items: center;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  padding: 16px;
  text-align: center;
}

.quality-agent__messages {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.quality-agent__msg {
  font-size: 13px;
  line-height: 1.55;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
}

.quality-agent__msg.is-user {
  align-self: flex-end;
  background: #eff6ff;
}

.quality-agent__card-title {
  margin: 0 0 6px;
  font-weight: 600;
}

.quality-agent__preview {
  margin: 0 0 8px;
  word-break: break-word;
}

.quality-agent__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.quality-agent__composer {
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>