import type { QualityAgentModelOverride } from '../../../modules/quality-agent/quality-agent-contracts'

type StreamPart =
  | { type: 'stream-start'; warnings: [] }
  | { type: 'tool-call'; toolCallId: string; toolName: string; input: string }
  | { type: 'text-start'; id: string }
  | { type: 'text-delta'; id: string; delta: string }
  | { type: 'text-end'; id: string }
  | {
      type: 'finish'
      finishReason: 'stop' | 'tool-calls'
      usage: { inputTokens: number; outputTokens: number; totalTokens: number }
    }

type PromptMessage = {
  role: string
  content: Array<{ type: string }>
}

type CallOptions = {
  prompt: PromptMessage[]
}

const EMPTY_USAGE = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }

function hasToolResults(options: CallOptions): boolean {
  return options.prompt.some((message) => {
    if (message.role !== 'tool') return false
    return message.content.some((part) => part.type === 'tool-result')
  })
}

function toolCallStream(toolName: string, input: Record<string, unknown>): ReadableStream<StreamPart> {
  const textId = 'text-1'
  const toolCallId = 'call-1'
  const inputJson = JSON.stringify(input)
  return new ReadableStream<StreamPart>({
    start(controller) {
      controller.enqueue({ type: 'stream-start', warnings: [] })
      controller.enqueue({ type: 'text-start', id: textId })
      controller.enqueue({ type: 'text-delta', id: textId, delta: '我先按' })
      controller.enqueue({ type: 'text-end', id: textId })
      controller.enqueue({
        type: 'tool-call',
        toolCallId,
        toolName,
        input: inputJson,
      })
      controller.enqueue({ type: 'finish', finishReason: 'tool-calls', usage: EMPTY_USAGE })
      controller.close()
    },
  })
}

function textStream(text: string): ReadableStream<StreamPart> {
  const textId = 'text-1'
  return new ReadableStream<StreamPart>({
    start(controller) {
      controller.enqueue({ type: 'stream-start', warnings: [] })
      controller.enqueue({ type: 'text-start', id: textId })
      for (const ch of text) {
        controller.enqueue({ type: 'text-delta', id: textId, delta: ch })
      }
      controller.enqueue({ type: 'text-end', id: textId })
      controller.enqueue({ type: 'finish', finishReason: 'stop', usage: EMPTY_USAGE })
      controller.close()
    },
  })
}

/** 两轮替身模型：首轮发起 tool-call，次轮在工具执行后输出固定文本。 */
export function createTwoStepToolStubModel(params: {
  toolName: string
  toolInput: Record<string, unknown>
  finalText: string
}): QualityAgentModelOverride {
  const model = {
    specificationVersion: 'v2' as const,
    provider: 'ipqc-test',
    modelId: 'stub',
    supportedUrls: {},
    doGenerate() {
      throw new Error('tests use doStream only')
    },
    doStream(options: CallOptions) {
      const stream = hasToolResults(options)
        ? textStream(params.finalText)
        : toolCallStream(params.toolName, params.toolInput)
      return Promise.resolve({ stream })
    },
  }
  return model as unknown as QualityAgentModelOverride
}
