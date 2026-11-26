<template>
  <div class="quality-agent-turn">
    <QualityAgentMessage :item="userMessage" />
    <p v-if="run.status === 'running' && !interrupted" class="quality-agent-turn__progress" role="status">
      {{ turn.currentTool ? '正在' + turn.currentTool + '…' : turn.reply ? '正在生成回复…' : '正在处理请求…' }}
    </p>
    <details v-if="turn.activities.length" class="quality-agent-turn__tools">
      <summary>工具调用</summary>
      <ul><li v-for="activity in turn.activities" :key="activity.id">{{ activity.label }}</li></ul>
    </details>
    <QualityAgentMessage v-if="turn.reply" :item="turn.reply" />
    <section v-if="turn.results.length && (turn.reply || interrupted || run.status !== 'running')"
      class="quality-agent-turn__results" aria-label="本轮结果">
      <QualityAgentMessage v-for="result in turn.results" :key="result.id" :item="result" in-result-card />
    </section>
    <QualityAgentMessage v-if="turn.failure" :item="turn.failure" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { ConversationRun } from '@/api/agent-conversations'
import QualityAgentMessage from './quality-agent-message.vue'
import { presentAgentTurn } from './quality-agent-turn'

const props = defineProps<{ run: ConversationRun; interrupted: boolean }>()
const turn = computed(() => presentAgentTurn(props.run.messages, props.run.status !== 'running'))
const userMessage = computed(() => ({ id: props.run.id + ':user', type: 'user', data: { text: props.run.message } }))
</script>

<style lang="scss" scoped>
.quality-agent-turn {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;

  &__progress,
  &__tools {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  &__tools {
    summary {
      width: fit-content;
      cursor: pointer;
    }

    ul {
      margin: 6px 0;
      padding-left: 18px;
    }
  }

  &__results {
    display: grid;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 8px;

    > :deep(* + *) {
      padding-top: 8px;
      border-top: 1px solid var(--el-border-color-lighter);
    }
  }
}
</style>
