export interface ThrottledFn<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void
  cancel: () => void
}

/** 前缘节流：间隔内仅第一次调用会执行（对齐 mold `utils/debounce` 风格，用于同步点击） */
export function throttle<T extends (...args: never[]) => void>(fn: T, wait: number): ThrottledFn<T> {
  let lastCallAt = 0

  const throttled = ((...args: Parameters<T>) => {
    const now = Date.now()
    if (now - lastCallAt < wait) {
      return
    }
    lastCallAt = now
    fn(...args)
  }) as ThrottledFn<T>

  throttled.cancel = () => {
    lastCallAt = 0
  }

  return throttled
}