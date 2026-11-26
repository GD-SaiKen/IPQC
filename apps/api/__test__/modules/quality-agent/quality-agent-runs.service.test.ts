import { describe, expect, it, vi } from 'vitest'
import type { Response } from 'express'

import { apiError } from '../../../common/api-error'
import type { AuthUser } from '../../../modules/auth/auth.types'
import { QualityAgentRunsController } from '../../../modules/quality-agent/quality-agent-runs.controller'
import type { QualityAgentRunsService } from '../../../modules/quality-agent/quality-agent-runs.service'

describe('质量助手 SSE 接口', () => {
  it('跨用户访问在写入 SSE 响应头之前拒绝', async () => {
    const runs = {
      getRunForUser: vi.fn().mockRejectedValue(apiError(403, '无权访问此助手执行')),
      subscribe: vi.fn(),
    }
    const controller = new QualityAgentRunsController()
    Object.assign(controller, { runs: runs as unknown as QualityAgentRunsService })
    const response = { status: vi.fn(), flushHeaders: vi.fn() }
    const user = { id: 'user-b' } as AuthUser
    await expect(controller.events(user, 'run-a', undefined, response as unknown as Response))
      .rejects.toMatchObject({ status: 403 })
    expect(response.status).not.toHaveBeenCalled()
    expect(response.flushHeaders).not.toHaveBeenCalled()
    expect(runs.subscribe).not.toHaveBeenCalled()
  })
})
