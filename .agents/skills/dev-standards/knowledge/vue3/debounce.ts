/**
 * mold 同源：`frontend/src/utils/debounce.ts`
 * 筛选输入防抖；测试按钮请用 use-throttled-async，勿混用。
 */
export interface DebouncedFn<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void
  cancel: () => void
  flush: () => void
}

/** 通用防抖：支持 cancel / flush（清空搜索等场景立即提交） */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  wait: number,
): DebouncedFn<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastArgs: Parameters<T> | null = null

  const debounced = ((...args: Parameters<T>) => {
    lastArgs = args
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      lastArgs = null
      fn(...args)
    }, wait)
  }) as DebouncedFn<T>

  debounced.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    lastArgs = null
  }

  debounced.flush = () => {
    if (!timer || !lastArgs) return
    clearTimeout(timer)
    timer = null
    const args = lastArgs
    lastArgs = null
    fn(...args)
  }

  return debounced
}