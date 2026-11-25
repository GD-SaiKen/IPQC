import { HttpException } from '@nestjs/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CreateAgentRunInput } from '../../../modules/quality-agent/quality-agent-contracts'
import { QualityAgentRunsService } from '../../../modules/quality-agent/quality-agent-runs.service'

const input: CreateAgentRunInput = {
  message: '查本月 NG',
  context: {
    routeName: 'fa',
    workshopKey: '注塑',
    boardMonth: 6,
  },
}

function createRunsService() {
  const runtime = {
    assertAvailable: vi.fn(),
    streamRun: vi.fn().mockResolvedValue({
      textStream: (async function* () {
        yield 'ok'
      })(),
    }),
  }
  const runs = new QualityAgentRunsService()
  Object.assign(runs, {
    runtime,
    query: { query: vi.fn(), analyze: vi.fn() },
    previews: { createPreview: vi.fn() },
  })
  return { runs, runtime }
}

describe('QualityAgentRunsService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('跨用户不能订阅他人会话', () => {
    const { runs } = createRunsService()
    const { id } = runs.createRun('user-a', input)
    expect(() => runs.getRunForUser('user-b', id)).toThrow(HttpException)
  })

  it('首次订阅会启动执行且重放不重复执行', async () => {
    const { runs, runtime } = createRunsService()
    const { id } = runs.createRun('user-a', input)
    const ac = new AbortController()

    for await (const event of runs.subscribe('user-a', id, ac.signal)) {
      if (event.type === 'completed') break
    }

    expect(runtime.streamRun).toHaveBeenCalledTimes(1)

    for await (const event of runs.subscribe('user-a', id, ac.signal)) {
      if (event.type === 'completed') break
    }
    expect(runtime.streamRun).toHaveBeenCalledTimes(1)
  })
})