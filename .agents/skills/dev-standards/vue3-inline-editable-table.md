# Vue 3 + Element Plus — 行内编辑表格落地

契约与模式选型见 [inline-editable-table.md](inline-editable-table.md)。本文写 Vue 3 目录、控件与 composable 约定。Vue 2 项目可类比 `el-table` + Element UI 2，暂无独立 `vue2-inline-editable-table.md`。

## 1. 前置

- Vue 3.4+、`<script setup lang="ts">`、Element Plus 2.x。
- 列表写接口走 `src/api/*` + [http-client.md](http-client.md)；单元格 PATCH 失败不在页面重复 `ElMessage`。
- 组件目录：`components/<feature-kebab>/<feature-kebab>.vue`（例：`ipqc-data-grid/ipqc-data-grid.vue`）。

## 2. 推荐文件（台账 / 可复用包）

```text
src/components/ipqc-data-grid/
└── ipqc-data-grid.vue          # 工具栏 + el-table + 右键菜单 + pager

src/composables/
├── use-ipqc-grid-cell-commit.ts   # normalizeGridCell、commitGridCell
├── use-ipqc-ledger-save.ts        # persistLedgerCell、create/remove、insertRowInList
├── use-edit-history.ts            # 撤销 / 重做栈（默认 20 步）
└── ledger-table-key.ts              # tableId → API 表名

src/__test__/composables/
├── use-ipqc-grid-cell-commit.test.ts
├── use-edit-history.test.ts
└── use-ipqc-ledger-save.test.ts
```

项目可改名（如 `ledger-data-grid`），但 **`EditColumn` + 四个 composable 职责** 建议保持。

## 3. `ipqc-data-grid` 实现要点

### 3.1 表格

```vue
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
```

- `row-key`：优先 `row.id`，无 id 用稳定弱引用序号（勿用纯 `rowIndex` 作持久 key）。
- 可编辑列：`el-input`（草稿 `reactive` + blur 提交）、`el-select`（change 提交）。
- 单元格样式：`:deep(.cell .et-cell-control) { width: 100% }`（对齐 part-complaint live-editor）。

### 3.2 提交链

```ts
await commitGridCell({
  row,
  col,
  value,
  before,
  apiTable: ledgerApiTableFromId(props.tableId),
  history,
  onSaved: markSaved,
})
```

`commitGridCell` 内：无变化直接返回；有 `apiTable` 则 `persistLedgerCell`，否则仅改行对象；成功 `history.push`。

### 3.3 撤销 / 重做

1. `persistLedgerUndo` / `persistLedgerCell` 先调 API。
2. 再 `history.undo()` / `history.redo()`。
3. 监听 `window` `keydown`：`Ctrl/Cmd+Z`、`Ctrl/Cmd+Y`（仅焦点在表格内）。

### 3.4 增删行

- 工具栏「+ 新增行」→ `emit('add')`。
- 右键菜单 → `emit('add', { anchor, position })`。
- 页面：

```ts
import {
  createLedgerTableRow,
  insertRowInList,
  removeLedgerTableRow,
  type LedgerRowInsertOptions,
} from '@/composables/use-ipqc-ledger-save'

async function addRow(options?: LedgerRowInsertOptions) {
  const created = await createLedgerTableRow('fa', { /* 默认字段 */ })
  insertRowInList(store.db.fa, created, options)
  store.persist()
}
```

### 3.5 键盘与粘贴

- `Enter`：提交并同列下一行；`Tab`：提交并横向移动可编辑列。
- `Escape`：丢弃草稿。
- 从 Excel 粘贴 TSV：匹配当前页列，触发 `bulk-change`（与 IPQC 实现一致）。

## 4. part-complaint 式：`Crud` + 列插槽（批量保存）

不引入 `ipqc-data-grid` 时：

1. `Crud` `#table` 内放 `Table`，`columns` 中大量 `type: 'custom'`。
2. `#col-{prop}` 里 `el-input` / `el-select`，`@update:model-value` 写 `row.patch.*`。
3. 工具栏「保存（N）」调 bulk API；`rowClassName` 标脏行。
4. 刷新用 load guard 丢弃过期列表响应。

见 part-complaint `views/live-editor/index.vue`。

## 5. mold 式：debounce PATCH

任务详情内少量字段：`reactive` 草稿 + `debounce` → `patchXxx`；`saveMeta` 示保存态。不共用 `EditColumn` schema。

## 6. 与看板页组合

```text
SectionCard（标题）
  → IpqcDataGrid（明细可编辑）
KpiBoard / ChartsPanel（只读图表，见 echarts.md）
```

明细表 **不要** 塞进 `Crud` 的 `Table` schema 强行 `custom`  fifteen 列输入框。

## 7. 拷贝清单（`knowledge/inline-editable-table/`）

从 IPQC 或 knowledge 片段拷贝后必改：

- `ledger-table-key.ts` 表名映射
- 各页 `addRow` 默认字段
- `table-id` / `fileBase` / 搜索 placeholder

类型定义见 `knowledge/inline-editable-table/vue3/edit-column.types.ts`。