<template>
  <Echart :option="option" :height="chartHeight" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

export interface LineSeries {
  name: string
  color: string
  data: (number | null)[]
  area?: boolean
}

const props = withDefaults(
  defineProps<{
    labels: string[]
    series: LineSeries[]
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
  const yMax = props.max || Math.max(1, ...(vals.length ? vals : [1]))

  return {
    tooltip: { trigger: 'axis' },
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
      boundaryGap: false,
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
      type: 'line' as const,
      showSymbol: true,
      symbolSize: 6,
      connectNulls: false,
      lineStyle: { width: 2, color: s.color },
      itemStyle: { color: '#fff', borderColor: s.color, borderWidth: 2 },
      areaStyle: s.area ? { color: s.color, opacity: 0.07 } : undefined,
      data: s.data,
    })),
  }
})
</script>