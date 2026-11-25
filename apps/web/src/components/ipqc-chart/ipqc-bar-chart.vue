<template>
  <Echart :option="option" :height="chartHeight" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

export interface BarSeries {
  name: string
  color: string
  data: (number | null)[]
}

const props = withDefaults(
  defineProps<{
    labels: string[]
    series: BarSeries[]
    height?: number
    max?: number
    width?: number
  }>(),
  { height: 238, width: 880, max: 0 }
)

const chartHeight = computed(() => `${props.height}px`)

const option = computed<EChartOption>(() => {
  const vals = props.series.flatMap((s) =>
    s.data.filter((v): v is number => v != null)
  )
  const yMax =
    props.max ||
    Math.max(1, ...(vals.length ? vals : [1]))

  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend:
      props.series.length > 1
        ? { bottom: 0, textStyle: { fontSize: 11, color: '#46586e' } }
        : undefined,
    grid: {
      left: 8,
      right: 12,
      top: 16,
      bottom: props.series.length > 1 ? 28 : 8,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: props.labels,
      axisLabel: { fontSize: 10, color: '#8b9bb0' },
      axisLine: { lineStyle: { color: '#eef2f8' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      max: yMax > 0 ? yMax : undefined,
      minInterval: 1,
      axisLabel: { fontSize: 10, color: '#a8b6c7' },
      splitLine: { lineStyle: { color: '#eef2f8' } },
    },
    series: props.series.map((s) => ({
      name: s.name,
      type: 'bar' as const,
      barMaxWidth: 36,
      itemStyle: { color: s.color, borderRadius: [2, 2, 0, 0] },
      connectNulls: false,
      data: s.data,
    })),
  }
})
</script>