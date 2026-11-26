import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common'

import type { AuthUser } from '../auth/auth.types'
import { CurrentUser } from '../auth/current-user.decorator'
import { AgentConversationQueryDto } from './dto/agent-conversation-query.dto'
import { UpdateAgentConversationDto } from './dto/update-agent-conversation.dto'
import { QualityAgentConversationsService } from './quality-agent-conversations.service'

@Controller('agent-conversations')
export class QualityAgentConversationsController {
  constructor(private readonly conversations: QualityAgentConversationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: AgentConversationQueryDto) {
    return this.conversations.list(user.id, query.page, query.pageSize)
  }

  @Get('current')
  current(@CurrentUser() user: AuthUser) {
    return this.conversations.getCurrent(user.id)
  }

  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: AuthUser) {
    return this.conversations.create(user.id)
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: AgentConversationQueryDto) {
    return this.conversations.detail(user.id, id, query.page, query.pageSize)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateAgentConversationDto) {
    return this.conversations.update(user.id, id, input)
  }
}
