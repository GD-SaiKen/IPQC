import { Injectable } from '@nestjs/common'

import { apiError } from '../../common/api-error'
import { RuntimeConfigService } from '../../common/config/runtime-config.service'
import { buildQualityMastra } from './quality-agent-mastra-factory'
import { resolveAgentModelConfig } from './quality-agent-model-config'
import {
  QUALITY_AGENT_ID,
  type QualityAgentStreamRun,
  type QualityAgentStreamRunInput,
  type QualityAgentStreamRunOptions,
} from './quality-agent-contracts'

const DEFAULT_INSTRUCTIONS =
  '你是 IPQC 质量助手。按用户意图调用已注册工具，并用简洁中文说明结果。不要编造台账数据。'

function providerEnvKey(providerId: string): string | null {
  const map: Record<string, string> = {
    openai: 'OPENAI_API_KEY',
    anthropic: 'ANTHROPIC_API_KEY',
    google: 'GOOGLE_API_KEY',
  }
  return map[providerId] ?? null
}

@Injectable()
export class QualityAgentRuntimeService {
  constructor(private readonly runtimeConfig: RuntimeConfigService) {}

  assertAvailable(): void {
    const model = this.runtimeConfig.agentModel
    if (!model) {
      throw apiError(503, '质量助手未启用：请配置环境变量 IPQC_AGENT_MODEL')
    }
    if (!this.runtimeConfig.agentHasCredential(model)) {
      const provider = model.includes('/') ? model.split('/')[0] : 'openai'
      const envKey = providerEnvKey(provider)
      const hint = envKey
        ? `质量助手未启用：请配置 ${envKey} 或 IPQC_AGENT_API_KEY`
        : '质量助手未启用：请配置 IPQC_AGENT_API_KEY'
      throw apiError(503, hint)
    }
  }

  async streamRun(
    input: QualityAgentStreamRunInput,
    options: QualityAgentStreamRunOptions = {},
  ): Promise<QualityAgentStreamRun> {
    this.assertAvailable()
    const model = options.model ?? resolveAgentModelConfig(this.runtimeConfig)
    const mastra = await buildQualityMastra({
      model,
      tools: options.tools,
      instructions: options.instructions ?? DEFAULT_INSTRUCTIONS,
    })
    const agent = mastra.getAgentById(QUALITY_AGENT_ID)
    if (!agent) {
      throw apiError(500, '质量助手运行时初始化失败')
    }
    const prompt = input.message.trim()
    if (!prompt) {
      throw apiError(400, '消息不能为空')
    }
    return agent.stream(prompt, { abortSignal: options.abortSignal })
  }
}
