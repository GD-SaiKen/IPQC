<template>
  <Echart :option="option" :height="chartHeight" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

export interface ParetoItem {
  n: string
  cnt: number
  rest?: boolean
}

const props = withDefaults(
  defineProps<{
    items: ParetoItem[]
    top?: number
    height?: number
    width?: number
  }>(),
  { top: 99, height: 400, width: 1120 }
)

const chartHeight = computed(() => `${props.height}px`)

const arranged = computed<ParetoItem[]>(() => {
  const head = props.items.slice(0, props.top)
  const rest = props.items.slice(props.top)
  if (!rest.length) return head
  return [
    ...head,
    {
      n: `其余 ${rest.length} 项`,
      cnt: rest.reduce((a, b) => a + b.cnt, 0),
      rest: true,
    },
  ]
})

function colorOf(it: ParetoItem, i: number): string {
  if (it.rest) return '#cbd5e1'
  return i < 3 ? '#dc2626' : i < 6 ? '#ea8a3c' : '#9db6d6'
}

function shortName(n: string): string {
  return n.length > 9 ? `${n.slice(0, 9)}…` : n
}

const option = computed<EChartOption>(() => {
  const items = arranged.value
  const labels = items.map((it) => shortName(it.n))
  const counts = items.map((it) => it.cnt)
  const total = counts.reduce((a, b) => a + b, 0) || 1
  let acc = 0
  const cumulative = items.map((it) => {
    acc += it.cnt
    return +((acc / total) * 100).toFixed(1)
  })
  const maxB = Math.ceil((Math.max(1, ...counts) * 1.02) / 4) * 4
  const barColors = items.map((it, i) => colorOf(it, i))

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    legend: {
      bottom: 0,
      textStyle: { fontSize: 11, color: '#46586e' },
      data: ['项次', '累计占比 %'],
    },
    grid: { left: 8, right: 48, top: 28, bottom: 64, containLabel: true },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: {
        fontSize: 11,
        color: '#7d8ea3',
        rotate: 45,
        interval: 0,
      },
      axisLine: { lineStyle: { color: '#eef2f8' } },
      axisTick: { show: false },
    },
    yAxis: [
      {
        type: 'value',
        max: maxB,
        minInterval: 1,
        axisLabel: { fontSize: 10, color: '#a8b6c7' },
        splitLine: { lineStyle: { color: '#eef2f8' } },
      },
      {
        type: 'value',
        max: 100,
        min: 0,
        axisLabel: { formatter: '{value}%', fontSize: 10, color: '#c9a37a' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '项次',
        type: 'bar',
        barMaxWidth: 46,
        data: counts.map((v, i) => ({
          value: v,
          itemStyle: { color: barColors[i], borderRadius: [2, 2, 0, 0] },
        })),
        label: {
          show: true,
          position: 'top',
          fontSize: 10,
          color: '#7d8ea3',
        },
      },
      {
        name: '累计占比 %',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: true,
        symbolSize: 7,
        lineStyle: { width: 1.8, color: '#1d4ed8' },
        itemStyle: { color: '#fff', borderColor: '#1d4ed8', borderWidth: 2 },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: '#f59e0b', type: 'dashed', width: 1.2 },
          label: {
            formatter: '80% 关键少数线',
            color: '#b45309',
            fontSize: 10,
          },
          data: [{ yAxis: 80 }],
        },
        data: cumulative,
      },
    ],
  }
})
</script>