# 行内编辑表格（台账 · 看板明细 · 大面积单元格改数）

与 [crud.md](crud.md) 的「弹窗 / 抽屉表单编辑列表行」互补：用户在 **`el-table` 单元格内直接改值**，落库策略分三种模式。本文是**模式选型 + 分层契约**；Vue 3 落地见 [vue3-inline-editable-table.md](vue3-inline-editable-table.md)。

**不要**把行内编辑塞进 `components/crud/Table`：CRUD 表是 schema 只读/操作列 + 弹窗表单；行内编辑是另一套容器与提交节奏。

## 1. 三种参考实现（跨项目）

| 维度 | part-complaint `live-editor` | mold 任务行内 | IPQC 台账 `ipqc-data-grid` |
|------|------------------------------|---------------|---------------------------|
| 表格壳 | `Crud` + `Table` + 列插槽 | `Crud` 列表 / 任务页表格 | 自研 `ipqc-data-grid`（`el-table`） |
| 单元格 | `#col-{prop}` 内 `el-input` / `el-select` | 草稿 + debounce PATCH | `EditColumn[]` → 控件映射 |
| 变更节奏 | 写本地 `patch`，**批量保存** | 改完 **debounce → PATCH** | **blur / change → PATCH** |
| 脏标 | `rowClassName` + `dirtyCount` | `saveMeta` / pending | 无整行脏标；单格「已保存」时间 |
| 撤销 | 刷新合并 / 冲突 pick | 服务端为准 | 本地 `useEditHistory`（约 20 步）+ 同步 PATCH |
| 增删行 | 表尾 ±（删仅未落库末行） | 业务流内 | 工具栏 + **右键** 上/下插入、删除 |
| 适用 | 字段多、流程工位、冲突合并 | 任务向导、少量字段 | 质量台账、Pinia 快照、单格审计 |

## 2. 选型（一分钟）

| 场景 | 推荐模式 |
|------|----------|
| 多列即时写后端、要撤销单格 | IPQC：失焦 / change + `useEditHistory` |
| 一次保存多行、与冲突 / 工位绑定 | part-complaint：草稿 + bulk save |
| 任务页少量字段、自动保存 | mold：debounce PATCH |
| 标准后台「点编辑进抽屉」 | 仍用 [crud.md](crud.md) + `Form`，不用本文 |

## 3. 分层契约（与 REST 信封一致）

行内编辑的写操作仍遵守 [SKILL.md](SKILL.md)「前后端统一约定」：`PATCH /:id` 字段级更新、`POST` 创建、`DELETE` 删除；前端 `request` 解包 `data`，失败由拦截器提示。

| 层 | 负责 | 不负责 |
|----|------|--------|
| 页面 `views/*/index.vue` | `EditColumn[]` / 列插槽、默认值、`addRow` / `deleteRow` 业务体、Pinia `persist` | 单元格键盘、pager、撤销栈机械 |
| 行内表格组件 | 渲染、草稿、`commit` 时机、工具栏搜索分页、导出 CSV、撤销快捷键 | 业务列含义、台账表名映射 |
| `composables/*-ledger-save` | `persistLedgerCell`、`createLedgerTableRow`、`removeLedgerTableRow`、`insertRowInList` | UI |
| `composables/*-grid-cell-commit` | 规范化、`commitGridCell`、与 history 联动 | 列 label 文案 |

判定标准：**换一个台账表还能用 → 组件 / composable；字段默认、车间选项 → 页面。**

## 4. 列类型契约（`EditColumn`）

| 字段 | 含义 |
|------|------|
| `key` | 行对象字段，camelCase |
| `label` | 表头 |
| `width` | `min-width` 提示 |
| `type` | `text`（默认）/ `num` / `select` |
| `options` | `select` 可选值 |
| `readOnly` | 只读文本 |
| `format` + `tone` | 计算列展示（`ok` / `warn` / `dan` 等样式） |

提交规则：

- `text` / `num`：`el-input` **blur** 后 `commitGridCell`；`num` 经 `normalizeGridCell`（空串允许）。
- `select`：`el-select` **change** 即提交。
- `format` / `readOnly`：不提交。

## 5. 组件对外事件（IPQC 参考名）

| 事件 | 时机 |
|------|------|
| `change` | 单格保存成功 |
| `bulk-change` | 多格粘贴等批量本地变更（页面再 `persist`） |
| `add` | 可选 `{ anchor, position: 'above' \| 'below' }`；无参=插表头 |
| `delete` | 确认后删行 |

页面典型装配：

```vue
<IpqcDataGrid
  table-id="fa"
  :rows="rows"
  :columns="columns"
  show-add
  show-delete
  @change="persist"
  @bulk-change="persist"
  @add="addRow"
  @delete="deleteRow"
/>
```

## 6. 与 CRUD 的分工

| 能力 | CRUD `Table` | 行内编辑表格 |
|------|----------------|-------------|
| 筛选条 + 服务端分页列表 | ✓ | 可选（IPQC 用工具栏客户端搜索 + 分页） |
| 新建 / 编辑主数据 | `Form` + drawer | 单元格 + `POST` 空行 |
| 删除 | 操作列按钮 | 删列 / 右键 / 工具栏 |
| 列 schema | `ColumnSchema` | `EditColumn` |

看板下挂「可编辑明细表」：KPI + 图表仍用 [echarts.md](echarts.md)；明细区用行内编辑组件，**不要**在 `Crud` 里堆 `#col-*` 十数个输入框。

## 7. 知识库与 canonical 实现

- 类型片段：`knowledge/inline-editable-table/vue3/edit-column.types.ts`
- 页面用法片段：`knowledge/inline-editable-table/vue3/page-usage.snippet.vue`
- **完整参考仓库**：`GD-SaiiKen/IPQC` → `apps/web/src/components/ipqc-data-grid/`、`use-ipqc-grid-cell-commit.ts`、`use-ipqc-ledger-save.ts`

新仓库可拷贝 IPQC 上述文件并改 `ledger-table-key` 映射；勿引入 RevoGrid 等第三方网格除非 SDD 明确要求。

## 8. 单测建议

| 对象 | 测什么 |
|------|--------|
| `normalizeGridCell` / `commitGridCell` | 数字规范化、非法 select、API 失败不入栈 |
| `useEditHistory` | 栈上限、undo/redo、`peekRedo` |
| `insertRowInList` | 默认表头、相对 anchor 插入 |
| 组件 | 优先 composable 单测；组件 E2E 按 SDD |

测试路径：`src/__test__/`，镜像 `src/`（见 [vue3.md](vue3.md)）。