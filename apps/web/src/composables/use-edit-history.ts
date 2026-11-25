import { computed, ref } from 'vue'

export interface EditEntry {
  row: Record<string, unknown>
  key: string
  before: unknown
  after: unknown
  label: string
  tableId: string
}

/**
 * 单元格编辑撤销/重做栈（业务层持久化仍由 afteredit 流程负责）。
 * 不含剪贴板/多格粘贴外的跨行结构历史（由业务页自行处理）。
 */
export function useEditHistory(tableId: string) {
  const stack = ref<EditEntry[]>([])
  const redoStack = ref<EditEntry[]>([])
  const canUndo = computed(() => stack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  const lastLabel = computed(() =>
    stack.value.length ? stack.value[stack.value.length - 1].label : '',
  )

  function push(entry: Omit<EditEntry, 'tableId'>): void {
    if (String(entry.before ?? '') === String(entry.after ?? '')) return
    stack.value.push({ ...entry, tableId })
    redoStack.value = []
    if (stack.value.length > 20) stack.value.shift()
  }

  function peek(): EditEntry | null {
    return stack.value.length ? stack.value[stack.value.length - 1] : null
  }

  function peekRedo(): EditEntry | null {
    return redoStack.value.length
      ? redoStack.value[redoStack.value.length - 1]
      : null
  }

  function undo(): EditEntry | null {
    const entry = stack.value.pop()
    if (!entry) return null
    redoStack.value.push(entry)
    entry.row[entry.key] = entry.before
    return entry
  }

  function redo(): EditEntry | null {
    const entry = redoStack.value.pop()
    if (!entry) return null
    stack.value.push(entry)
    entry.row[entry.key] = entry.after
    return entry
  }

  function clear(): void {
    stack.value = []
    redoStack.value = []
  }

  return {
    stack,
    canUndo,
    canRedo,
    lastLabel,
    push,
    peek,
    peekRedo,
    undo,
    redo,
    clear,
  }
}