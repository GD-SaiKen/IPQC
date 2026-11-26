import { describe, expect, it, vi } from 'vitest'

import { TEST_ACTION_COOLDOWN_MS, useThrottledAsync } from './use-throttled-async'

describe('useThrottledAsync', () => {
  it('进行中忽略重复 run', async () => {
    let resolve!: () => void
    const fn = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolve = r
        }),
    )
    const { run } = useThrottledAsync(fn)

    const p1 = run()
    const p2 = run()
    expect(fn).toHaveBeenCalledTimes(1)

    resolve()
    await Promise.all([p1, p2])
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('结束后冷却期内忽略', async () => {
    vi.useFakeTimers()
    const fn = vi.fn(async () => undefined)
    const { run } = useThrottledAsync(fn, { cooldownMs: TEST_ACTION_COOLDOWN_MS })

    await run()
    await run()
    expect(fn).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(TEST_ACTION_COOLDOWN_MS)
    await run()
    expect(fn).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})