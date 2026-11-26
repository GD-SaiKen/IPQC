import type { AgentEventInput, QualityAgentStreamRun } from './quality-agent-contracts'

const PUBLIC_TOOLS: Record<string, string> = {
  queryfa: '查询明细', analyzefa: '汇总分析', preparefaaction: '生成填写预览',
}

export async function streamQualityAgentReply(
  stream: QualityAgentStreamRun['fullStream'],
  emit: (event: AgentEventInput) => Promise<void>,
): Promise<void> {
  let initialText = ''
  let afterTool = false
  let stepUsesTools = false
  let hasReply = false
  const calls = new Map<string, string>()

  async function pushText(text: string) {
    if (!text) return
    hasReply = true
    await emit({ type: 'textDelta', data: { text } })
  }

  for await (const chunk of stream) {
    if (chunk.type === 'text-delta' && !stepUsesTools) {
      if (afterTool) await pushText(chunk.payload.text)
      else initialText += chunk.payload.text
    } else if (chunk.type === 'tool-call-input-streaming-start' || chunk.type === 'tool-call') {
      const { toolCallId, toolName } = chunk.payload
      if (calls.has(toolCallId)) continue
      stepUsesTools = true
      initialText = ''
      if (hasReply) {
        hasReply = false
        await emit({ type: 'replyReset', data: { ok: true } })
      }
      const tool = PUBLIC_TOOLS[toolName.replaceAll('-', '').toLowerCase()] ?? '业务工具'
      calls.set(toolCallId, tool)
      await emit({ type: 'toolProgress', data: { callId: toolCallId, tool, status: 'running' } })
    } else if (chunk.type === 'tool-result' || chunk.type === 'tool-error') {
      const { toolCallId } = chunk.payload
      const tool = calls.get(toolCallId)
      if (!tool || (chunk.type === 'tool-result' && chunk.payload.preliminary)) continue
      const failed = chunk.type === 'tool-error' || chunk.payload.isError
      await emit({ type: 'toolProgress', data: { callId: toolCallId, tool, status: failed ? 'failed' : 'completed' } })
    } else if (chunk.type === 'step-finish') {
      if (stepUsesTools) afterTool = true
      stepUsesTools = false
    }
  }
  await pushText(initialText)
}
