<template>
  <Echart v-if="data.length" class="spark" :option="option" height="22px" />
  <span v-else class="muted">—</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Echart from '@/components/echart/echart.vue'
import type { EChartOption } from '@/components/echart/echart.vue'

const props = withDefaults(
  defineProps<{ data: number[]; color?: string }>(),
  { color: '#2563eb' }
)

const option = computed<EChartOption>(() => ({
  grid: { left: 0, right: 0, top: 2, bottom: 2 },
  xAxis: {
    type: 'category',
    show: false,
    data: props.data.map((_, i) => String(i)),
    boundaryGap: false,
  },
  yAxis: { type: 'value', show: false, scale: true },
  series: [
    {
      type: 'line',
      showSymbol: false,
      smooth: false,
      data: props.data,
      lineStyle: { width: 1.6, color: props.color },
    },
  ],
}))
</script>

<style scoped>
.spark {
  width: 74px;
}
.muted {
  color: #a8b6c7;
}
</style>