# 行内编辑表格（knowledge）

规范：[inline-editable-table.md](../../inline-editable-table.md)、[vue3-inline-editable-table.md](../../vue3-inline-editable-table.md)。

本目录提供**可拷贝的类型与页面片段**。完整可运行实现以 **IPQC** 仓库为准：

- `apps/web/src/components/ipqc-data-grid/ipqc-data-grid.vue`
- `apps/web/src/composables/use-ipqc-grid-cell-commit.ts`
- `apps/web/src/composables/use-ipqc-ledger-save.ts`
- `apps/web/src/composables/use-edit-history.ts`

## 目录

| 路径 | 用途 |
|------|------|
| [vue3/edit-column.types.ts](vue3/edit-column.types.ts) | `EditColumn`、`LedgerRowInsertOptions` 类型 |
| [vue3/page-usage.snippet.vue](vue3/page-usage.snippet.vue) | 页面装配示例 |

## 拷贝顺序

1. 拷贝 composable 三件套 + `ledger-table-key`（或改为你项目的 API 映射）。
2. 拷贝 `ipqc-data-grid.vue`，按需改名。
3. 页面声明 `EditColumn[]`，实现 `addRow` / `deleteRow` / `persist`。
4. 在 `src/__test__/composables/` 保留或迁移单测。

## 勿拷贝

- RevoGrid / 第三方 spreadsheet 网格（除非 SDD 另行规定）。
- 将行内编辑并入 `components/crud/table.vue`。