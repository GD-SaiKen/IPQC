import { Inject, Injectable } from '@nestjs/common'

import { PrismaService } from '../../common/prisma/prisma.service'
import type { FaAnalysisResult, FaFilters, FaLedgerRecord, FaQueryResult } from './quality-agent-contracts'
import { buildFaAnalysisResult, buildFaQueryResult } from './quality-agent-fa-core'

@Injectable()
export class QualityAgentQueryService {
  @Inject(PrismaService)
  private readonly prisma!: PrismaService

  async loadFaRecords(): Promise<FaLedgerRecord[]> {
    const rows = await this.prisma.ledgerFa.findMany({
      select: {
        id: true,
        date: true,
        dept: true,
        pn: true,
        item: true,
        stage: true,
        result: true,
      },
    })
    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      dept: row.dept,
      pn: row.pn,
      item: row.item,
      stage: row.stage,
      result: row.result,
    }))
  }

  async query(filters: FaFilters, page = 1, pageSize = 10): Promise<FaQueryResult> {
    const rows = await this.loadFaRecords()
    return buildFaQueryResult(rows, filters, page, pageSize)
  }

  async analyze(
    filters: FaFilters,
    groupBy: 'inspectionItem' | 'workshop',
  ): Promise<FaAnalysisResult> {
    const rows = await this.loadFaRecords()
    return buildFaAnalysisResult(rows, filters, groupBy)
  }
}