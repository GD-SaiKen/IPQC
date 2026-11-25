/**
 * 行内编辑表列 schema（与 IPQC EditColumn 对齐，拷贝到新项目后放 composable 或 types 文件）
 */

export type EditColumnTone = 'ok' | 'warn' | 'dan' | ''

export type EditColumnType = 'text' | 'num' | 'select'

export type LedgerRow = Record<string, unknown>

export interface EditColumn {
  key: string
  label: string
  width?: number
  type?: EditColumnType
  options?: string[]
  readOnly?: boolean
  format?: (row: LedgerRow) => string
  tone?: (row: LedgerRow) => EditColumnTone
}

export interface LedgerRowInsertOptions<T = LedgerRow> {
  anchor?: T
  position?: 'above' | 'below'
}