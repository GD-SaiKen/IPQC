import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common'
import type { Response } from 'express'

import { apiError } from '../../common/api-error'

import { CurrentUser } from '../auth/current-user.decorator'
import type { AuthUser } from '../auth/auth.types'
import { CreateAgentRunDto } from './dto/create-agent-run.dto'
import { QualityAgentRunsService } from './quality-agent-runs.service'

@Controller('agent-runs')
export class QualityAgentRunsController {
  @Inject(QualityAgentRunsService)
  private readonly runs!: QualityAgentRunsService

  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: AuthUser, @Body() body: CreateAgentRunDto) {
    return this.runs.createRun(user.id, body)
  }

  @Get(':id/events')
  async events(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const cursor = lastEventId === undefined ? 0 : Number(lastEventId)
    if ((lastEventId !== undefined && !/^\d+$/.test(lastEventId)) || !Number.isSafeInteger(cursor) || cursor > 2_147_483_647) {
      throw apiError(400, '流式事件游标无效')
    }
    await this.runs.getRunForUser(user.id, id)
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders()

    const ac = new AbortController()
    res.on('close', () => ac.abort())

    try {
      for await (const event of this.runs.subscribe(user.id, id, cursor, ac.signal)) {
        if (event.type === 'heartbeat') {
          res.write(': heartbeat\n\n')
          continue
        }
        res.write(`id: ${event.id}\nevent: ${event.type}\n`)
        res.write(`data: ${JSON.stringify(event.data)}\n\n`)
      }
    } finally {
      res.end()
    }
  }
}
