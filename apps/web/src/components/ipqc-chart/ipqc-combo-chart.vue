<template>
  <Echart :option="option" :height="chartHeight" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

const props = withDefaults(
  defineProps<{
    labels: string[]
    bars: number[]
    line: number[]
    height?: number
    width?: number
  }>(),
  { height: 258, width: 760 }
)

const chartHeight = computed(() => `${props.height}px`)

function niceMax(v: number): number {
  if (!v || v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  const s =
    n <= 1
      ? 1
      : n <= 1.5
        ? 1.5
        : n <= 2
          ? 2
          : n <= 2.5
            ? 2.5
            : n <= 3
              ? 3
              : n <= 4
                ? 4
                : n <= 5
                  ? 5
                  : n <= 8
                    ? 8
                    : 10
  return s * p
}

function tickMax(raw: number): number {
  return niceMax(Math.max(1, raw) / 4) * 4
}

const option = computed<EChartOption>(() => {
  const maxB = tickMax(Math.max(1, ...props.bars) * 1.06)
  const maxL = tickMax(Math.max(1, ...props.line) * 1.15)

  return {
    tooltip: { trigger: 'axis' },
    legend: {
      bottom: 0,
      textStyle: { fontSize: 11, color: '#46586e' },
      data: ['NG 批次数（左轴）', '批次不良率 %（右轴）'],
    },
    grid: { left: 8, right: 48, top: 20, bottom: 32, containLabel: true },
    xAxis: {
      type: 'category',
      data: props.labels,
      axisLabel: { fontSize: 10, color: '#8b9bb0' },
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
        max: maxL,
        axisLabel: { fontSize: 10, color: '#c9a37a' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'NG 批次数（左轴）',
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: '#a9c3ea', borderRadius: [2, 2, 0, 0] },
        data: props.bars,
      },
      {
        name: '批次不良率 %（右轴）',
        type: 'line',
        yAxisIndex: 1,
        showSymbol: true,
        symbolSize: 8,
        lineStyle: { width: 2, color: '#dc2626' },
        itemStyle: { color: '#fff', borderColor: '#dc2626', borderWidth: 2 },
        label: {
          show: true,
          position: 'top',
          fontSize: 9,
          color: '#c0392b',
        },
        data: props.line,
      },
    ],
  }
})
</script>