import { describe, expect, it } from 'vitest'

import { insertRowInList } from '@/composables/use-ipqc-ledger-save'

describe('insertRowInList', () => {
  it('默认插到表头', () => {
    const list = [{ id: '1' }, { id: '2' }]
    insertRowInList(list, { id: '0' })
    expect(list.map((r) => r.id)).toEqual(['0', '1', '2'])
  })

  it('可在锚点上下方插入', () => {
    const anchor = { id: '2' }
    const list = [{ id: '1' }, anchor, { id: '3' }]
    insertRowInList(list, { id: 'a' }, { anchor, position: 'above' })
    expect(list.map((r) => r.id)).toEqual(['1', 'a', '2', '3'])
    insertRowInList(list, { id: 'b' }, { anchor, position: 'below' })
    expect(list.map((r) => r.id)).toEqual(['1', 'a', '2', 'b', '3'])
  })
})