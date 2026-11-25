<!-- 片段：看板 / 卡片下挂可编辑台账表 -->
<script setup lang="ts">
import type { EditColumn } from './edit-column.types'
import {
  createLedgerTableRow,
  insertRowInList,
  removeLedgerTableRow,
  type LedgerRowInsertOptions,
} from '@/composables/use-ipqc-ledger-save'

const columns: EditColumn[] = [
  { key: 'date', label: '日期', width: 100 },
  { key: 'status', label: '状态', width: 96, type: 'select', options: ['OK', 'NG'] },
  { key: 'qty', label: '数量', width: 80, type: 'num' },
]

function persist(): void {
  // store.persist() 或刷新 KPI
}

async function addRow(options?: LedgerRowInsertOptions): Promise<void> {
  const created = await createLedgerTableRow('fa', {
    date: new Date().toISOString().slice(0, 10),
    status: 'OK',
    qty: '',
  })
  insertRowInList(rows, created, options)
  persist()
}

async function deleteRow(row: Record<string, unknown>): Promise<void> {
  await removeLedgerTableRow('fa', row)
  const i = rows.indexOf(row)
  if (i >= 0) rows.splice(i, 1)
  persist()
}

const rows: Record<string, unknown>[] = []
</script>

<template>
  <IpqcDataGrid
    table-id="fa"
    :rows="rows"
    :columns="columns"
    :page-size="15"
    show-add
    show-delete
    @change="persist"
    @bulk-change="persist"
    @add="addRow"
    @delete="deleteRow"
  />
</template>