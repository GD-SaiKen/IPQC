import { Module } from '@nestjs/common'

import { PrismaModule, RuntimeConfigModule } from './common'
import { AuthModule } from './modules/auth/auth.module'
import { LedgerModule } from './modules/ledger/ledger.module'
import { LedgerSyncModule } from './modules/ledger-sync/ledger-sync.module'
import { QualityAgentModule } from './modules/quality-agent/quality-agent.module'

@Module({
  imports: [RuntimeConfigModule, PrismaModule, AuthModule, LedgerModule, LedgerSyncModule, QualityAgentModule],
})
export class AppModule {}
