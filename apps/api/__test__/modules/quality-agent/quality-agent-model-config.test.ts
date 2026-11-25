import { describe, expect, it } from 'vitest'

import { RuntimeConfigService } from '../../../common/config/runtime-config.service'
import { resolveAgentModelConfig } from '../../../modules/quality-agent/quality-agent-model-config'

describe('resolveAgentModelConfig', () => {
  it('agentBaseUrl 自动补全 /v1', () => {
    const prev = { ...process.env }
    process.env.IPQC_AGENT_BASE_URL = 'https://gateway.example'
    const runtime = new RuntimeConfigService()
    expect(runtime.agentBaseUrl).toBe('https://gateway.example/v1')
    process.env = prev
  })

  it('自定义网关时补全 openai/ 前缀并带上 url 与 apiKey', () => {
    const prev = { ...process.env }
    process.env.IPQC_AGENT_MODEL = 'deepseek-chat'
    process.env.IPQC_AGENT_API_KEY = 'sk-test'
    process.env.IPQC_AGENT_BASE_URL = 'https://gateway.example/v1'
    const runtime = new RuntimeConfigService()
    const cfg = resolveAgentModelConfig(runtime)
    expect(cfg).toEqual({
      id: 'openai/deepseek-chat',
      apiKey: 'sk-test',
      url: 'https://gateway.example/v1',
    })
    process.env = prev
  })
})