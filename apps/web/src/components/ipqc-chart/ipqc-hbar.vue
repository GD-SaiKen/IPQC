<template>
  <Echart :option="option" :height="chartHeight" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

export interface HBarItem {
  label: string
  value: number
  text?: string | number
  color?: string
  title?: string
}

const props = withDefaults(
  defineProps<{ items: HBarItem[]; color?: string; max?: number }>(),
  { color: '#2563eb', max: 0 }
)

const chartHeight = computed(() => {
  const rows = Math.max(1, props.items.length)
  return `${Math.min(320, Math.max(80, rows * 32 + 24))}px`
})

const option = computed<EChartOption>(() => {
  const xMax =
    props.max || Math.max(1, ...props.items.map((i) => i.value))
  const labels = props.items.map((i) => i.label)
  const colors = props.items.map((i) => i.color || props.color)

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    grid: { left: 8, right: 56, top: 4, bottom: 4, containLabel: true },
    xAxis: {
      type: 'value',
      max: xMax,
      minInterval: 1,
      axisLabel: { show: false },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'category',
      data: labels,
      inverse: true,
      axisLabel: { fontSize: 12, color: '#46586e', width: 88, overflow: 'truncate' },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 8,
        data: props.items.map((it, i) => ({
          value: it.value,
          itemStyle: { color: colors[i], borderRadius: 4 },
        })),
        label: {
          show: true,
          position: 'right',
          fontSize: 12,
          color: '#64748b',
          formatter: (p: { dataIndex?: number }) => {
            const it = props.items[p.dataIndex ?? 0]
            return it?.text != null ? String(it.text) : String(it?.value ?? '')
          },
        },
      },
    ],
  }
})
</script>