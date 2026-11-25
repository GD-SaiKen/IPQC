import type { RuntimeConfigService } from '../../common/config/runtime-config.service'
import type { QualityAgentModelOverride } from './quality-agent-contracts'

/** 将环境变量解析为 Mastra 可识别的模型配置（含 OpenAI 兼容端点）。 */
export function resolveAgentModelConfig(runtime: RuntimeConfigService): QualityAgentModelOverride {
  const raw = runtime.agentModel?.trim()
  if (!raw) {
    throw new Error('IPQC_AGENT_MODEL missing')
  }
  const apiKey = runtime.agentApiKey ?? undefined
  const baseUrl = runtime.agentBaseUrl ?? undefined
  const id = raw.includes('/') ? raw : `openai/${raw}`
  if (apiKey || baseUrl) {
    return {
      id,
      ...(apiKey ? { apiKey } : {}),
      ...(baseUrl ? { url: baseUrl } : {}),
    } as QualityAgentModelOverride
  }
  return id
}