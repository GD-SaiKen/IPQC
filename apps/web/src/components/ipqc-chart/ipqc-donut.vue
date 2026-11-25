<template>
  <div class="donut">
    <Echart class="donut__chart" :option="option" height="150px" />
    <div class="donut__legend">
      <div v-for="it in items" :key="it.label" class="donut__item">
        <i :style="{ background: it.color }" />
        <span class="donut__label">{{ it.label }}</span>
        <b>{{ it.value }}</b>
        <span class="donut__pct">{{ pct(it.value) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

export interface DonutItem {
  label: string
  value: number
  color: string
}

const props = withDefaults(
  defineProps<{ items: DonutItem[]; unit?: string }>(),
  { unit: '总量' }
)

const total = computed(() => props.items.reduce((a, b) => a + b.value, 0) || 1)

function pct(v: number): string {
  return `${((v / total.value) * 100).toFixed(1)}%`
}

const option = computed<EChartOption>(() => ({
  tooltip: { trigger: 'item' },
  series: [
    {
      type: 'pie',
      radius: ['58%', '76%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      label: { show: false },
      labelLine: { show: false },
      data: props.items.map((it) => ({
        name: it.label,
        value: it.value,
        itemStyle: { color: it.color },
      })),
    },
  ],
  graphic: [
    {
      type: 'text',
      left: 'center',
      top: '42%',
      style: {
        text: String(total.value),
        fontSize: 21,
        fontWeight: 700,
        fill: '#101a29',
        textAlign: 'center',
      },
    },
    {
      type: 'text',
      left: 'center',
      top: '54%',
      style: {
        text: props.unit,
        fontSize: 10,
        fill: '#8b9bb0',
        textAlign: 'center',
      },
    },
  ],
}))
</script>

<style scoped>
.donut {
  display: flex;
  gap: 14px;
  align-items: center;
}
.donut__chart {
  width: 150px;
  flex: 0 0 150px;
}
.donut__legend {
  flex: 1;
  min-width: 0;
}
.donut__item {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
  font-size: 11.5px;
  color: #46586e;
}
.donut__item i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  display: inline-block;
  flex: none;
}
.donut__label {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.donut__item b {
  font-variant-numeric: tabular-nums;
}
.donut__pct {
  width: 46px;
  text-align: right;
  color: #a8b6c7;
}
</style>