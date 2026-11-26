import { HttpException } from '@nestjs/common'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { RuntimeConfigService } from '../../../common/config/runtime-config.service'
import { QualityAgentRuntimeService } from '../../../modules/quality-agent/quality-agent-runtime.service'
import { createTwoStepToolStubModel } from './quality-agent-test-model'
import { streamQualityAgentReply } from '../../../modules/quality-agent/quality-agent-reply'
import type { AgentEventInput } from '../../../modules/quality-agent/quality-agent-contracts'

const ENV_BACKUP = { ...process.env }

afterEach(() => {
  process.env = { ...ENV_BACKUP }
})

describe('QualityAgentRuntimeService', () => {
  function createService(): QualityAgentRuntimeService {
    return new QualityAgentRuntimeService(new RuntimeConfigService())
  }

  it('未配置助手模型时 assertAvailable 返回可读提示', async () => {
    delete process.env.IPQC_AGENT_MODEL
    delete process.env.IPQC_AGENT_API_KEY
    delete process.env.OPENAI_API_KEY
    const service = createService()
    try {
      service.assertAvailable()
      expect.unreachable('应抛出配置错误')
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException)
      const response = (error as HttpException).getResponse() as { message?: string }
      expect(response.message).toMatch(/IPQC_AGENT_MODEL/)
    }
  })

  it('缺少助手配置时主 API 启动链路不要求 IPQC_AGENT_MODEL', () => {
    delete process.env.IPQC_AGENT_MODEL
    delete process.env.IPQC_AGENT_API_KEY
    const config = new RuntimeConfigService()
    expect(config.agentModel).toBeNull()
    expect(config.agentHasCredential('openai/gpt-test')).toBe(false)
  })

  it('替身模型可通过 Mastra 运行带输入校验的工具并产生文本增量', async () => {
    process.env.IPQC_AGENT_MODEL = 'openai/gpt-test'
    process.env.IPQC_AGENT_API_KEY = 'test-key'

    const { createTool } = await import('@mastra/core/tools')
    const echoTool = createTool({
      id: 'echo-ping',
      description: '回显校验后的消息',
      inputSchema: z.object({
        message: z.string().min(1).max(20),
      }),
      execute: async ({ message }) => ({ ok: true, message }),
    })

    const stubModel = createTwoStepToolStubModel({
      toolName: 'echo-ping',
      toolInput: { message: 'ping' },
      finalText: 'tool-ok',
    })

    const service = createService()
    const stream = await service.streamRun(
      { message: '请调用工具' },
      {
        model: stubModel,
        tools: { echoPing: echoTool },
        instructions: '必须调用 echo-ping 工具后再用一句话回复用户。',
      },
    )

    const events: AgentEventInput[] = []
    await streamQualityAgentReply(stream.fullStream, async (event) => { events.push(event) })
    expect(events.flatMap((event) => event.type === 'toolProgress' ? [event.data.status] : [])).toEqual(['running', 'completed'])
    expect(events.flatMap((event) => event.type === 'textDelta' ? [event.data.text] : []).join('')).toBe('tool-ok')
  }, 30_000)
})
