import { Module } from '@nestjs/common'

import { AgentWritePreviewsController } from './agent-write-previews.controller'
import { AgentWritePreviewsService } from './agent-write-previews.service'
import { QualityAgentQueryService } from './quality-agent-query.service'
import { QualityAgentRunsController } from './quality-agent-runs.controller'
import { QualityAgentRunsService } from './quality-agent-runs.service'
import { QualityAgentRuntimeService } from './quality-agent-runtime.service'

@Module({
  controllers: [AgentWritePreviewsController, QualityAgentRunsController],
  providers: [
    QualityAgentRuntimeService,
    QualityAgentQueryService,
    AgentWritePreviewsService,
    QualityAgentRunsService,
  ],
  exports: [
    QualityAgentRuntimeService,
    QualityAgentQueryService,
    AgentWritePreviewsService,
    QualityAgentRunsService,
  ],
})
export class QualityAgentModule {}