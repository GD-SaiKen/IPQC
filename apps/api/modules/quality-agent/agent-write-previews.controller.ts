import { Body, Controller, Inject, Param, Patch } from '@nestjs/common'

import { CurrentUser } from '../auth/current-user.decorator'
import type { AuthUser } from '../auth/auth.types'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import { UpdateAgentWritePreviewDto } from './dto/update-agent-write-preview.dto'

@Controller('agent-write-previews')
export class AgentWritePreviewsController {
  @Inject(AgentWritePreviewsService)
  private readonly previews!: AgentWritePreviewsService

  @Patch(':id')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: UpdateAgentWritePreviewDto) {
    return this.previews.decide(user.id, id, body.decision)
  }
}