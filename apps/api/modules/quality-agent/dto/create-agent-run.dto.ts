import { Type } from 'class-transformer'
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator'

import { FA_WORKSHOP_KEYS } from '../quality-agent-contracts'

class AgentRunFiltersDto {
  @IsString()
  startDate!: string

  @IsString()
  endDate!: string

  @IsIn([...FA_WORKSHOP_KEYS, '全部'])
  workshopKey!: (typeof FA_WORKSHOP_KEYS)[number] | '全部'

  @IsOptional()
  @IsString()
  partNumber?: string

  @IsOptional()
  @IsString()
  inspectionItem?: string

  @IsOptional()
  @IsString()
  stage?: string

  @IsOptional()
  @IsIn(['OK', 'NG'])
  result?: 'OK' | 'NG'
}

class AgentRunContextDto {
  @IsString()
  routeName!: string

  @IsIn([...FA_WORKSHOP_KEYS, '全部'])
  workshopKey!: (typeof FA_WORKSHOP_KEYS)[number] | '全部'

  @IsInt()
  @Min(0)
  @Max(12)
  boardMonth!: number

  @IsOptional()
  @IsUUID()
  referencedRowId?: string

  @IsOptional()
  @ValidateNested()
  @Type(() => AgentRunFiltersDto)
  previousFilters?: AgentRunFiltersDto
}

class AgentRunHistoryItemDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant'

  @IsString()
  @MinLength(1)
  content!: string
}

export class CreateAgentRunDto {
  @IsString()
  @MinLength(1)
  message!: string

  @ValidateNested()
  @Type(() => AgentRunContextDto)
  context!: AgentRunContextDto

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentRunHistoryItemDto)
  history?: AgentRunHistoryItemDto[]
}