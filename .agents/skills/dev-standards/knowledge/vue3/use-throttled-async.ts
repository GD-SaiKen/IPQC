import { ref, type Ref } from 'vue'

/** 测试连接 / 试连 / 探测：结束后冷却，避免连点重复打网关或 SMB */
export const TEST_ACTION_COOLDOWN_MS = 800

export interface ThrottledAsyncOptions {
  /** 单次结束后多少毫秒内忽略再次触发（默认 {@link TEST_ACTION_COOLDOWN_MS}） */
  cooldownMs?: number
}

export interface KeyedThrottledAsync {
  /** 进行中或冷却期内返回 `undefined` */
  run: <T>(key: string, fn: () => Promise<T>) => Promise<T | undefined>
  isBusy: (key: string) => boolean
}

function cooldownBlocked(lastFinishedAt: number, cooldownMs: number): boolean {
  return Date.now() - lastFinishedAt < cooldownMs
}

/**
 * 单按钮：暴露 `busy` 给 `:loading`，`run` 内互斥 + 冷却。
 */
export function useThrottledAsync<T extends (...args: never[]) => Promise<void>>(
  fn: T,
  options?: ThrottledAsyncOptions,
): { busy: Ref<boolean>; run: (...args: Parameters<T>) => Promise<void> } {
  const cooldownMs = options?.cooldownMs ?? TEST_ACTION_COOLDOWN_MS
  const busy = ref(false)
  let inFlight = false
  let lastFinishedAt = 0

  async function run(...args: Parameters<T>): Promise<void> {
    if (inFlight || busy.value) {
      return
    }
    if (cooldownBlocked(lastFinishedAt, cooldownMs)) {
      return
    }
    inFlight = true
    busy.value = true
    try {
      await fn(...args)
    } finally {
      inFlight = false
      busy.value = false
      lastFinishedAt = Date.now()
    }
  }

  return { busy, run }
}

/**
 * 表格行等多实例：按 key 分别互斥与冷却（如每槽「测试」）。
 */
export function createKeyedThrottledAsync(options?: ThrottledAsyncOptions): KeyedThrottledAsync {
  const cooldownMs = options?.cooldownMs ?? TEST_ACTION_COOLDOWN_MS
  const inFlight = new Set<string>()
  const lastFinishedAt = new Map<string, number>()

  function isBusy(key: string): boolean {
    return inFlight.has(key)
  }

  async function run<T>(key: string, fn: () => Promise<T>): Promise<T | undefined> {
    if (inFlight.has(key)) {
      return undefined
    }
    const last = lastFinishedAt.get(key) ?? 0
    if (cooldownBlocked(last, cooldownMs)) {
      return undefined
    }
    inFlight.add(key)
    try {
      return await fn()
    } finally {
      inFlight.delete(key)
      lastFinishedAt.set(key, Date.now())
    }
  }

  return { run, isBusy }
}