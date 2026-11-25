<template>
  <div ref="root" class="et" @click="closeCtxMenu">
    <div class="et-toolbar">
      <input
        v-model="query"
        class="et-search"
        :placeholder="placeholder || '搜索（料号 / 品名 / 不良描述 / 责任人）'"
        @input="page = 0"
      />
      <span class="et-hint">
        共 <b>{{ filteredRows.length }}</b> 条<template v-if="filteredRows.length !== rows.length"> / 全部 {{ rows.length }}</template>
        <template v-if="unit"> · {{ unit }}</template>
      </span>
      <span class="et-editable">✎ 可直接编辑</span>
      <span class="et-save">{{ savedAt ? `已保存 ${savedAt}` : '失焦自动保存' }}</span>
      <span class="et-spacer" />
      <button type="button" class="et-btn" :disabled="!history.canUndo.value" @click="undoEdit">
        ↶ 撤销
      </button>
      <button type="button" class="et-btn" :disabled="!history.canRedo.value" @click="redoEdit">
        ↷ 重做
      </button>
      <button
        v-if="showDelete"
        type="button"
        class="et-btn"
        :disabled="!selectedRow"
        @click="deleteSelected"
      >
        删除选中行
      </button>
      <button v-if="showAdd" type="button" class="et-btn" @click="emitAdd()">+ 新增行</button>
      <button type="button" class="et-btn" @click="exportCsv">导出 CSV</button>
    </div>

    <div class="et-table-wrap">
      <el-table
        :data="pageRows"
        border
        size="small"
        max-height="520"
        :row-key="rowKey"
        highlight-current-row
        :row-class-name="tableRowClass"
        @row-click="onRowClick"
        @row-contextmenu="onRowContextMenu"
      >
        <el-table-column
          v-for="col in columns"
          :key="col.key"
          :label="col.label"
          :min-width="col.width || 90"
          :prop="col.key"
          show-overflow-tooltip
        >
          <template #default="{ row, $index }">
            <span
              v-if="col.format"
              class="et-render"
              :class="col.tone ? `et-badge et-badge--${col.tone(row)}` : ''"
            >{{ col.format(row) }}</span>
            <span
              v-else-if="col.readOnly"
              class="et-render et-render--muted"
            >{{ displayCell(row, col) }}</span>
            <el-select
              v-else-if="col.type === 'select'"
              :model-value="String(row[col.key] ?? '')"
              size="small"
              class="et-cell-control"
              @focus="activate"
              @change="onSelect(row, col, $event)"
            >
              <el-option v-for="op in col.options || []" :key="op" :label="op" :value="op" />
            </el-select>
            <el-input
              v-else
              :model-value="draftValue(row, col)"
              size="small"
              class="et-cell-control"
              :class="{ 'et-cell-control--num': col.type === 'num' }"
              :inputmode="col.type === 'num' ? 'decimal' : undefined"
              @focus="beginEdit(row, col)"
              @update:model-value="onDraft(row, col, $event)"
              @compositionstart="composing = true"
              @compositionend="onCompositionEnd(row, col, $event)"
              @blur="commitCell(row, col)"
              @keydown="onKeydown($event, row, col, $index)"
              @paste="onPaste($event, $index, col.key)"
            />
          </template>
        </el-table-column>
        <template #empty>
          <span class="et-empty">没有符合条件的数据</span>
        </template>
      </el-table>
    </div>

    <div
      v-if="ctxMenu.visible"
      class="et-ctx-menu"
      :style="{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }"
      @click.stop
    >
      <button v-if="showAdd" type="button" @click="ctxInsert('above')">在上方插入行</button>
      <button v-if="showAdd" type="button" @click="ctxInsert('below')">在下方插入行</button>
      <button v-if="showDelete" type="button" class="danger" @click="ctxDelete">删除行</button>
    </div>

    <div class="et-pager">
      <span>第 {{ page + 1 }} / {{ pages }} 页</span>
      <span class="et-spacer" />
      <button type="button" class="et-btn" :disabled="page === 0" @click="page--">上一页</button>
      <button type="button" class="et-btn" :disabled="page >= pages - 1" @click="page++">下一页</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ledgerApiTableFromId } from '@/composables/ledger-table-key'
import {
  commitGridCell,
  normalizeGridCell,
} from '@/composables/use-ipqc-grid-cell-commit'
import {
  persistLedgerCell,
  persistLedgerUndo,
  type LedgerRowInsertOptions,
} from '@/composables/use-ipqc-ledger-save'
import { useEditHistory } from '@/composables/use-edit-history'
import { downloadCsv } from '@/composables/use-table-export'

type Row = Record<string, unknown>

export interface EditColumn {
  key: string
  label: string
  width?: number
  type?: 'text' | 'num' | 'select'
  options?: string[]
  readOnly?: boolean
  format?: (row: Row) => string
  tone?: (row: Row) => 'ok' | 'warn' | 'dan' | ''
}

const props = withDefaults(
  defineProps<{
    tableId: string
    rows: Row[]
    columns: EditColumn[]
    pageSize?: number
    unit?: string
    placeholder?: string
    showAdd?: boolean
    showDelete?: boolean
    fileBase?: string
    rowClass?: (row: Row) => string
    focusRowId?: string
  }>(),
  {
    pageSize: 20,
    unit: '',
    placeholder: '',
    showAdd: false,
    showDelete: false,
    fileBase: '',
  },
)

const emit = defineEmits<{
  change: [row: Row, key: string, value: unknown]
  'bulk-change': []
  add: [options?: LedgerRowInsertOptions<Row>]
  delete: [row: Row]
}>()

let activeTable = ''
const root = ref<HTMLElement | null>(null)
const query = ref('')
const page = ref(0)
const composing = ref(false)
const savedAt = ref('')
const selectedRow = ref<Row | null>(null)
const drafts = reactive<Record<string, string>>({})
const history = useEditHistory(props.tableId)
const ctxMenu = reactive({
  visible: false,
  x: 0,
  y: 0,
  row: null as Row | null,
})

const rowIds = new WeakMap<object, number>()
let nextRowId = 1

function stableRowId(row: Row): number {
  if (!rowIds.has(row)) rowIds.set(row, nextRowId++)
  return rowIds.get(row) as number
}

function rowKey(row: Row): string {
  const id = row.id
  return id != null && id !== '' ? String(id) : `draft-${stableRowId(row)}`
}

const filteredRows = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.rows
  return props.rows.filter((row) =>
    props.columns.some((col) => {
      const v = col.format ? col.format(row) : row[col.key]
      return String(v ?? '').toLowerCase().includes(q)
    }),
  )
})

const pages = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / props.pageSize)))
const pageRows = computed(() =>
  filteredRows.value.slice(page.value * props.pageSize, (page.value + 1) * props.pageSize),
)

watch(pages, (n) => {
  if (page.value > n - 1) page.value = n - 1
})

watch(
  () => props.rows,
  () => {
    history.clear()
    selectedRow.value = null
    closeCtxMenu()
  },
)

watch(
  () => props.focusRowId,
  (id) => {
    if (!id) return
    const idx = filteredRows.value.findIndex((row) => String(row.id ?? '') === id)
    if (idx < 0) return
    page.value = Math.floor(idx / props.pageSize)
  },
  { immediate: true },
)

function draftKey(row: Row, col: EditColumn): string {
  return `${stableRowId(row)}:${col.key}`
}

function draftValue(row: Row, col: EditColumn): string {
  const k = draftKey(row, col)
  return k in drafts ? drafts[k] : String(row[col.key] ?? '')
}

function displayCell(row: Row, col: EditColumn): string {
  const v = row[col.key]
  return v == null || v === '' ? '—' : String(v)
}

function tableRowClass({ row }: { row: Row }): string {
  return props.rowClass?.(row) ?? ''
}

function onRowClick(row: Row): void {
  activeTable = props.tableId
  selectedRow.value = row
}

function onRowContextMenu(row: Row, _column: unknown, event: MouseEvent): void {
  event.preventDefault()
  activeTable = props.tableId
  selectedRow.value = row
  ctxMenu.row = row
  ctxMenu.x = event.clientX
  ctxMenu.y = event.clientY
  ctxMenu.visible = true
}

function closeCtxMenu(): void {
  ctxMenu.visible = false
  ctxMenu.row = null
}

function emitAdd(options?: LedgerRowInsertOptions<Row>): void {
  closeCtxMenu()
  emit('add', options)
}

function ctxInsert(position: 'above' | 'below'): void {
  if (!ctxMenu.row) return
  emitAdd({ anchor: ctxMenu.row, position })
}

function ctxDelete(): void {
  const row = ctxMenu.row
  closeCtxMenu()
  if (row) void confirmDelete(row)
}

function activate(): void {
  activeTable = props.tableId
}

function beginEdit(row: Row, col: EditColumn): void {
  activate()
  const k = draftKey(row, col)
  if (!(k in drafts)) drafts[k] = String(row[col.key] ?? '')
}

function onDraft(row: Row, col: EditColumn, value: string): void {
  drafts[draftKey(row, col)] = value
}

function onCompositionEnd(row: Row, col: EditColumn, ev: CompositionEvent): void {
  composing.value = false
  onDraft(row, col, (ev.target as HTMLInputElement).value)
}

async function commitCell(row: Row, col: EditColumn, raw?: string): Promise<void> {
  if (col.readOnly || col.format || col.type === 'select') return
  const k = draftKey(row, col)
  const before = row[col.key]
  const text = raw != null ? raw : k in drafts ? drafts[k] : String(before ?? '')
  const value = normalizeGridCell(col, text)
  delete drafts[k]
  const apiTable = ledgerApiTableFromId(props.tableId)
  const ok = await commitGridCell({
    row,
    col,
    value,
    before,
    apiTable,
    history,
    onSaved: markSaved,
  })
  if (!ok) return
  emit('change', row, col.key, value)
}

async function onSelect(row: Row, col: EditColumn, value: string): Promise<void> {
  activate()
  const before = row[col.key]
  const apiTable = ledgerApiTableFromId(props.tableId)
  const ok = await commitGridCell({
    row,
    col,
    value,
    before,
    apiTable,
    history,
    onSaved: markSaved,
  })
  if (!ok) return
  emit('change', row, col.key, value)
}

function markSaved(): void {
  savedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

function colIndexByKey(key: string): number {
  return props.columns.findIndex((c) => c.key === key)
}

function isEditable(col: EditColumn | undefined): boolean {
  return Boolean(col && !col.readOnly && !col.format)
}

function focusRowCol(rowIndex: number, colIndex: number): void {
  const wrap = root.value?.querySelector('.et-table-wrap')
  if (!wrap) return
  const rows = wrap.querySelectorAll('.el-table__body-wrapper tbody tr')
  const rowEl = rows[rowIndex]
  if (!rowEl) return
  const inputs = rowEl.querySelectorAll<HTMLElement>(
    '.el-input__inner, .el-select__wrapper',
  )
  const el = inputs[colIndex]
  el?.focus()
}

function onKeydown(
  ev: KeyboardEvent,
  row: Row,
  col: EditColumn,
  rowIndex: number,
): void {
  if (ev.isComposing || composing.value) return
  const ci = colIndexByKey(col.key)
  if (ci < 0) return

  if (ev.key === 'Escape') {
    delete drafts[draftKey(row, col)]
    ;(ev.target as HTMLElement).blur()
    return
  }
  if (ev.key === 'Enter') {
    ev.preventDefault()
    void commitCell(row, col, (ev.target as HTMLInputElement).value).then(() => {
      const next = rowIndex + 1
      if (next < pageRows.value.length) void nextTick(() => focusRowCol(next, ci))
      else (ev.target as HTMLElement).blur()
    })
    return
  }
  if (ev.key === 'Tab') {
    const dir = ev.shiftKey ? -1 : 1
    let c = ci + dir
    let r = rowIndex
    const tryFocus = (): boolean => {
      while (r >= 0 && r < pageRows.value.length) {
        const column = props.columns[c]
        if (isEditable(column)) {
          void nextTick(() => focusRowCol(r, c))
          return true
        }
        c += dir
        if (c >= props.columns.length) {
          r += 1
          c = 0
        } else if (c < 0) {
          r -= 1
          c = props.columns.length - 1
        }
        if (r < 0 || r >= pageRows.value.length) break
      }
      return false
    }
    ev.preventDefault()
    void commitCell(row, col, (ev.target as HTMLInputElement).value).then(() => {
      tryFocus()
    })
  }
}

function onPaste(ev: ClipboardEvent, startRow: number, startKey: string): void {
  const raw = (ev.clipboardData?.getData('text/plain') || '').replace(/\r/g, '')
  if (!raw || !/[\t\n]/.test(raw)) return
  ev.preventDefault()
  const lines = raw.split('\n')
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  const grid = lines.map((l) => l.split('\t'))
  const startCi = colIndexByKey(startKey)
  if (startCi < 0) return
  let count = 0
  grid.forEach((line, dri) => {
    const row = pageRows.value[startRow + dri]
    if (!row) return
    line.forEach((text, dci) => {
      const col = props.columns[startCi + dci]
      if (!isEditable(col)) return
      const value = normalizeGridCell(col!, text)
      if (col!.type === 'select' && !(col!.options || []).includes(String(value))) return
      const before = row[col!.key]
      if (String(value) === String(before ?? '')) return
      row[col!.key] = value
      history.push({
        row,
        key: col!.key,
        before,
        after: value,
        label: col!.label,
      })
      count++
    })
  })
  if (!count) {
    ElMessage.warning('粘贴内容与本表字段不匹配')
    return
  }
  Object.keys(drafts).forEach((k) => delete drafts[k])
  markSaved()
  emit('bulk-change')
  ElMessage.success(
    `已填入 ${grid.length} 行 × ${Math.max(...grid.map((l) => l.length))} 列`,
  )
}

async function undoEdit(): Promise<void> {
  const pending = history.peek()
  if (!pending) return
  const apiTable = ledgerApiTableFromId(props.tableId)
  if (apiTable) {
    try {
      await persistLedgerUndo(apiTable, pending.row, pending.key, pending.before, pending.after)
    } catch {
      return
    }
  }
  const entry = history.undo()
  if (!entry) return
  delete drafts[`${stableRowId(entry.row)}:${entry.key}`]
  markSaved()
  emit('change', entry.row, entry.key, entry.before)
  ElMessage.success(`已撤销「${entry.label}」→ ${entry.before === '' ? '空' : entry.before}`)
}

async function redoEdit(): Promise<void> {
  const pending = history.peekRedo()
  if (!pending) return
  const apiTable = ledgerApiTableFromId(props.tableId)
  if (apiTable) {
    try {
      await persistLedgerCell(
        apiTable,
        pending.row,
        pending.key,
        pending.after,
        pending.before,
      )
    } catch {
      return
    }
  }
  const entry = history.redo()
  if (!entry) return
  markSaved()
  emit('change', entry.row, entry.key, entry.after)
  ElMessage.success(`已重做「${entry.label}」→ ${entry.after === '' ? '空' : entry.after}`)
}

async function deleteSelected(): Promise<void> {
  if (!selectedRow.value) return
  await confirmDelete(selectedRow.value)
}

async function confirmDelete(row: Row): Promise<void> {
  try {
    await ElMessageBox.confirm('删除本行后需重新录入，是否继续？', '删除记录', {
      type: 'warning',
    })
  } catch {
    return
  }
  emit('delete', row)
}

function exportCsv(): void {
  downloadCsv(
    props.fileBase || `IPQC_${props.tableId}`,
    props.columns.map((c) => ({
      key: c.key,
      label: c.label,
      format: c.format ? (row: Row) => c.format!(row) : undefined,
    })),
    filteredRows.value,
  )
}

function onGlobalKeydown(ev: KeyboardEvent): void {
  if (!(ev.ctrlKey || ev.metaKey)) return
  if (activeTable !== props.tableId) return
  if (!root.value?.contains(document.activeElement)) return
  const key = ev.key.toLowerCase()
  if (key === 'z' && !ev.shiftKey) {
    ev.preventDefault()
    void undoEdit()
    return
  }
  if (key === 'y' || (key === 'z' && ev.shiftKey)) {
    ev.preventDefault()
    void redoEdit()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<style scoped>
.et {
  position: relative;
  border: 1px solid #e3e8f0;
  border-radius: 8px;
  background: #fff;
  margin-bottom: 12px;
}
.et-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-bottom: 1px solid #edf1f6;
}
.et-search {
  width: 280px;
  max-width: 100%;
  padding: 5px 9px;
  border: 1px solid #dbe3ee;
  border-radius: 6px;
  font-size: 12px;
  color: #1f2733;
}
.et-hint,
.et-save {
  font-size: 11.5px;
  color: #7a8494;
}
.et-hint b {
  color: #1f2733;
}
.et-editable {
  font-size: 11px;
  color: #0f766e;
  background: #e6f6f4;
  border-radius: 999px;
  padding: 2px 8px;
}
.et-save {
  color: #0f9d58;
}
.et-spacer {
  flex: 1;
}
.et-btn {
  border: 1px solid #dbe3ee;
  background: #fff;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12px;
  color: #46586e;
  cursor: pointer;
  white-space: nowrap;
}
.et-btn:hover:not(:disabled) {
  border-color: #3b6fe0;
  color: #3b6fe0;
}
.et-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.et-table-wrap {
  padding: 0 1px;
}
.et-table-wrap :deep(.el-table) {
  font-size: 12px;
}
.et-table-wrap :deep(.el-table .cell) {
  padding: 2px 6px;
}
.et-table-wrap :deep(.el-table .cell .et-cell-control) {
  width: 100%;
}
.et-table-wrap :deep(.el-table .cell .et-cell-control--num .el-input__inner) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.et-table-wrap :deep(tr.row-ng td) {
  background: #fff5f5;
}
.et-render {
  display: inline-block;
  padding: 2px 4px;
}
.et-render--muted {
  color: #64748b;
}
.et-badge {
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
}
.et-badge--ok {
  background: #e8f6ee;
  color: #0b7a45;
}
.et-badge--warn {
  background: #fdf5df;
  color: #a16207;
}
.et-badge--dan {
  background: #fde8e8;
  color: #b91c1c;
}
.et-empty {
  color: #a8b6c7;
  padding: 16px 0;
}
.et-pager {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 11.5px;
  color: #7a8494;
  border-top: 1px solid #edf1f6;
}
.et-ctx-menu {
  position: fixed;
  z-index: 3000;
  min-width: 140px;
  padding: 4px 0;
  border: 1px solid #e3e8f0;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
}
.et-ctx-menu button {
  display: block;
  width: 100%;
  border: none;
  background: none;
  text-align: left;
  padding: 8px 14px;
  font-size: 12px;
  color: #1f2733;
  cursor: pointer;
}
.et-ctx-menu button:hover {
  background: #f4f7fb;
}
.et-ctx-menu button.danger {
  color: #b91c1c;
}
</style>