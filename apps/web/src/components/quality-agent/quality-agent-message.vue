<template>
  <Bubble :placement="item.type === 'user' ? 'end' : 'start'" :variant="item.type === 'user' ? 'filled' : 'outlined'"
    class="quality-agent-message" :class="{ 'is-in-result-card': inResultCard }">
    <template #content>
      <p v-if="item.type === 'user'" class="quality-agent-message__text">{{ text }}</p>
      <XMarkdown v-else-if="item.type === 'textDelta'" :markdown="text" :allow-html="false" :sanitize="true"
        :enable-latex="false" class="quality-agent-message__markdown" />
      <p v-else-if="item.type === 'runFailed'" class="quality-agent-message__error">
        {{ failureMessage }}
      </p>
      <section v-else-if="query" class="quality-agent-message__card">
        <strong>查询结果 · {{ query.total }} 条</strong>
        <p v-if="!query.total">当前范围内未查到记录</p>
        <ul v-else>
          <li v-for="row in query.list.slice(0, 5)" :key="row.id">
            <span>{{ row.date }} · {{ row.workshopKey }} · {{ row.partNumber }} · {{ row.inspectionItem || '未填写检验项' }} · {{ row.result }}</span>
            <div class="quality-agent-message__actions">
              <el-button link type="primary" @click="openFaDetail(query.filters, row.id)">查看记录</el-button>
              <el-button link @click="referenceRow(row.id)">引用此记录</el-button>
            </div>
          </li>
        </ul>
        <el-button v-if="query.total" link type="primary" @click="openFaDetail(query.filters)">查看全部明细</el-button>
      </section>
      <section v-else-if="analysis" class="quality-agent-message__card">
        <strong>分析结果</strong>
        <p>筛选命中 {{ analysis.total }} 条 · {{ analysis.ngCount }} 条 NG</p>
        <p>NG 率 {{ formatRate(analysis.ngRate) }}<span v-if="analysisRateTotal">（{{ analysis.ngCount }} ÷ {{ analysisRateTotal }}）</span></p>
        <ul v-if="analysis.groups.length">
          <li v-for="group in analysis.groups" :key="group.kind + group.label">
            <span>{{ group.label }} · {{ group.ngCount }} 条 NG<span v-if="group.kind === 'workshop'"> · {{ formatRate(group.ngRate) }}</span></span>
            <el-button link type="primary" @click="openFaDetail(group.filters)">查看明细</el-button>
          </li>
        </ul>
        <el-button link type="primary" @click="openFaDetail(analysis.filters)">查看全部明细</el-button>
      </section>
      <section v-else-if="preview" class="quality-agent-message__card">
        <strong>填写对策 · {{ previewLabel }}</strong>
        <p>{{ preview.row.date }} · {{ preview.row.workshopKey }} · {{ preview.row.partNumber }} · {{ preview.row.inspectionItem }}</p>
        <p>原值 {{ preview.before.action || '空' }}</p>
        <p>拟填 {{ preview.after.action }}</p>
        <div class="quality-agent-message__actions">
          <template v-if="previewStatus === 'pending'">
            <el-button type="primary" size="small" :disabled="!!previewBusy"
              @click="decidePreview(preview.id, 'confirm', preview.row.id)">确认填写</el-button>
            <el-button size="small" :disabled="!!previewBusy" @click="decidePreview(preview.id, 'cancel')">取消</el-button>
          </template>
          <el-button v-if="previewStatus !== 'unavailable'" link type="primary" @click="referenceRow(preview.row.id)">引用此记录</el-button>
        </div>
      </section>
    </template>
  </Bubble>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Bubble, XMarkdown } from 'vue-element-plus-x'

import type { ConversationMessage, PreviewStatus } from '@/api/agent-conversations'
import type { AgentFilters } from '@/api/quality-agent'
import { useQualityAgent } from './use-quality-agent'

type Row = { id: string; date: string; workshopKey: string; partNumber: string; inspectionItem: string; result: string }
type Group = { label: string; ngCount: number; filters: AgentFilters } & (
  { kind: 'workshop'; ngRate: number | null } | { kind: 'inspectionItem' }
)
type Query = { filters: AgentFilters; total: number; list: Row[] }
type Analysis = { filters: AgentFilters; total: number; ngCount: number; ngRate: number | null; rateTotal?: number; groups: Group[] }
type Preview = {
  id: string; row: Row; before: { action: string }; after: { action: string }; expiresAt: string; status?: PreviewStatus
}

const props = defineProps<{ item: ConversationMessage; inResultCard?: boolean }>()
const { decidePreview, openFaDetail, previewBusy, referenceRow } = useQualityAgent()
const text = computed(() => (props.item.data as { text?: string }).text ?? '')
const failureMessage = computed(() => (props.item.data as { message?: string }).message ?? '回复未完成')
const query = computed(() => props.item.type === 'queryResult' ? props.item.data as Query : null)
const analysis = computed(() => props.item.type === 'analysisResult' ? props.item.data as Analysis : null)
const analysisRateTotal = computed(() => analysis.value?.rateTotal ?? (analysis.value?.filters.result ? 0 : analysis.value?.total))
const preview = computed(() => props.item.type === 'writePreview' ? props.item.data as Preview : null)
const previewStatus = computed<PreviewStatus>(() => {
  const current = preview.value
  if (!current) return 'unavailable'
  if (current.status && current.status !== 'pending') return current.status
  return Date.parse(current.expiresAt) <= Date.now() ? 'expired' : 'pending'
})
const previewLabel = computed(() => ({
  pending: '待确认', confirmed: '已确认', cancelled: '已取消', expired: '已过期', unavailable: '不可操作',
})[previewStatus.value])

function formatRate(rate: number | null): string {
  return rate === null ? '无样本' : rate.toFixed(2) + '%'
}
</script>

<style scoped>
.quality-agent-message { min-width: 0; overflow-wrap: anywhere; }
.quality-agent-message :deep(.el-bubble-content) { max-width: min(100%, 560px); min-width: 0; }
.is-in-result-card :deep(.el-bubble-content) { border: 0; padding: 0; background: transparent; }
.quality-agent-message__text { margin: 0; white-space: pre-wrap; }
.quality-agent-message__markdown { font-size: 14px; min-width: 0; max-width: 100%; overflow-x: auto; }
.quality-agent-message__card { font-size: 13px; line-height: 1.55; }
.quality-agent-message__card p { margin: 5px 0; white-space: pre-wrap; }
.quality-agent-message__card ul { list-style: none; padding: 0; margin: 6px 0; }
.quality-agent-message__card li { padding: 4px 0; border-top: 1px solid var(--el-border-color-lighter); }
.quality-agent-message__actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px; }
.quality-agent-message__actions :deep(.el-button + .el-button) { margin-left: 0; }
.quality-agent-message__error { margin: 0; color: var(--el-color-danger-dark-2); }
</style>
