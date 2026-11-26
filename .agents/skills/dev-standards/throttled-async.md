# 异步节流（测试 / 试连 / 探测按钮）

与 [knowledge/crud/vue3/debounced-input.vue](knowledge/crud/vue3/debounced-input.vue)、mold 项目 `frontend/src/utils/debounce.ts` 的**防抖**对称：防抖合并**输入**，节流限制**会落库的探测类点击**。

## 何时用

| 场景 | 用法 |
|------|------|
| 「测试连接」「试连」「用凭据测试」等**单按钮** | `useThrottledAsync` → `busy` 绑 `:loading`，`@click` 调 `run` |
| 表格行内「测试」等**按行 key** | `createKeyedThrottledAsync` → `run(rowKey, () => …)` |
| 纯同步连点（非 async） | `throttle`（`src/utils/throttle.ts`） |

仅 `:loading` **不够**：首个 tick 之前可连点两次；结束后无冷却仍可连打网关 / SMB。

## 行为约定

1. **互斥**：同一作用域进行中再次触发直接忽略（不排队）。
2. **冷却**：上次结束后 `TEST_ACTION_COOLDOWN_MS`（默认 **800ms**）内忽略；可用 `cooldownMs` 覆盖。
3. **错误**：不在封装内 `try/catch`；失败仍走 `request` 拦截器。业务 `fn` 早退（校验失败）也会结束冷却计时。

## 拷贝路径

| 知识库 | 目标 |
|--------|------|
| `knowledge/vue3/throttle.ts` | `src/utils/throttle.ts` |
| `knowledge/vue3/use-throttled-async.ts` | `src/composables/use-throttled-async.ts` |

单测模板：`knowledge/vue3/use-throttled-async.spec.ts` → `src/__test__/composables/use-throttled-async.spec.ts`

## 示例（单按钮）

```vue
<el-button :loading="testing" @click="testStored">测试已保存凭据</el-button>
```

```ts
import { useThrottledAsync } from '@/composables/use-throttled-async'

async function testStoredImpl(): Promise<void> {
  const result = await testUserShare(shareId)
  msgSuccess(result.message)
}

const { busy: testing, run: testStored } = useThrottledAsync(testStoredImpl)
```

## 示例（表格行）

```ts
const slotProbeThrottle = createKeyedThrottledAsync()

async function probeOne(row: SlotRow): Promise<void> {
  await slotProbeThrottle.run(row.slot, () => probeOneImpl(row))
}
```

## 与 mold 对齐处

mold `views/admin/settings/index.vue` 的「测试连接」仅用 `testing` + `finally`；新仓库应用本封装。筛选防抖仍用 `debounce` / `DebouncedInput`，**不要**对测试按钮用防抖。