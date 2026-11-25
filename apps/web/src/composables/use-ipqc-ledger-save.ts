import { ElMessage } from 'element-plus'

import {
  createLedgerRow,
  deleteLedgerRow,
  patchLedgerRow,
} from '@/api/ledger'
import type { LedgerApiTable } from '@/composables/ledger-table-key'

export interface LedgerRowInsertOptions<T = Record<string, unknown>> {
  anchor?: T
  position?: 'above' | 'below'
}

/** 在台账数组中插入新行：默认表头；可相对 anchor 上/下插入 */
export function insertRowInList<T>(
  list: T[],
  created: T,
  options?: LedgerRowInsertOptions<T>,
): void {
  if (!options?.anchor) {
    list.unshift(created)
    return
  }
  const i = list.indexOf(options.anchor)
  const at = i < 0 ? 0 : options.position === 'below' ? i + 1 : i
  list.splice(at, 0, created)
}

export async function persistLedgerCell(
  table: LedgerApiTable,
  row: Record<string, unknown>,
  key: string,
  value: unknown,
  before: unknown,
): Promise<void> {
  const id = String(row.id ?? '')
  if (!id) {
    throw new Error('缺少行 id，无法保存')
  }
  row[key] = value
  try {
    await patchLedgerRow(table, id, { [key]: value })
  } catch (error) {
    row[key] = before
    ElMessage.error('保存失败，请重试')
    throw error
  }
}

export async function persistLedgerUndo(
  table: LedgerApiTable,
  row: Record<string, unknown>,
  key: string,
  before: unknown,
  after: unknown,
): Promise<void> {
  await persistLedgerCell(table, row, key, before, after)
}

export async function createLedgerTableRow(
  table: LedgerApiTable,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    return await createLedgerRow(table, body)
  } catch {
    ElMessage.error('新增失败')
    throw new Error('create failed')
  }
}

export async function removeLedgerTableRow(
  table: LedgerApiTable,
  row: Record<string, unknown>,
): Promise<void> {
  const id = String(row.id ?? '')
  if (!id) {
    throw new Error('缺少行 id')
  }
  try {
    await deleteLedgerRow(table, id)
  } catch {
    ElMessage.error('删除失败')
    throw new Error('delete failed')
  }
}