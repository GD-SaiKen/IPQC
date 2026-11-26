import { Module } from '@nestjs/common'

import { AgentWritePreviewsController } from './agent-write-previews.controller'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import { QualityAgentConversationsController } from './quality-agent-conversations.controller'
import { QualityAgentConversationsService } from './quality-agent-conversations.service'
import { QualityAgentQueryService } from './quality-agent-query.service'
import { QualityAgentRunsController } from './quality-agent-runs.controller'
import { QualityAgentRunPersistenceService } from './quality-agent-run-persistence.service'
import { QualityAgentRunsService } from './quality-agent-runs.service'
import { QualityAgentRuntimeService } from './quality-agent-runtime.service'

@Module({
  controllers: [AgentWritePreviewsController, QualityAgentRunsController, QualityAgentConversationsController],
  providers: [
    QualityAgentRuntimeService,
    QualityAgentQueryService,
    AgentWritePreviewsService,
    QualityAgentRunsService,
    QualityAgentConversationsService,
    QualityAgentRunPersistenceService,
  ],
  exports: [
    QualityAgentRuntimeService,
    QualityAgentQueryService,
    AgentWritePreviewsService,
    QualityAgentRunsService,
  ],
})
export class QualityAgentModule {}
