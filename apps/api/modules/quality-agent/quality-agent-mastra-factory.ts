import type { Mastra } from '@mastra/core'

import { QUALITY_AGENT_ID, type QualityAgentModelOverride } from './quality-agent-contracts'
import type { ToolsInput } from '@mastra/core/agent'

export interface BuildQualityMastraParams {
  model: QualityAgentModelOverride
  tools?: ToolsInput
  instructions?: string
}

export async function buildQualityMastra(params: BuildQualityMastraParams): Promise<Mastra> {
  const [{ Mastra }, { Agent }] = await Promise.all([
    import('@mastra/core'),
    import('@mastra/core/agent'),
  ])

  const qualityAgent = new Agent({
    id: QUALITY_AGENT_ID,
    name: 'IPQC 质量助手',
    instructions:
      params.instructions?.trim() ||
      '你是 IPQC 质量助手。按用户意图调用已注册工具，并用简洁中文说明结果。',
    model: params.model,
    tools: params.tools ?? {},
  })

  return new Mastra({
    agents: { qualityAgent },
  })
}