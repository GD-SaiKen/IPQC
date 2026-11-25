import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common'
import type { Response } from 'express'

import { CurrentUser } from '../auth/current-user.decorator'
import type { AuthUser } from '../auth/auth.types'
import { CreateAgentRunDto } from './dto/create-agent-run.dto'
import { QualityAgentRunsService } from './quality-agent-runs.service'

@Controller('agent-runs')
export class QualityAgentRunsController {
  @Inject(QualityAgentRunsService)
  private readonly runs!: QualityAgentRunsService

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: CreateAgentRunDto) {
    return this.runs.createRun(user.id, body)
  }

  @Get(':id/events')
  async events(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders()

    const ac = new AbortController()
    res.on('close', () => ac.abort())

    try {
      for await (const event of this.runs.subscribe(user.id, id, ac.signal)) {
        if (event.type === 'heartbeat') {
          res.write(': heartbeat\n\n')
          continue
        }
        res.write(`event: ${event.type}\n`)
        res.write(`data: ${JSON.stringify(event.data)}\n\n`)
      }
    } finally {
      res.end()
    }
  }
}