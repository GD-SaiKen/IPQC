import { Type } from 'class-transformer'
import { IsDefined, IsIn, IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator'

import { FA_WORKSHOP_KEYS, type AgentRunContext } from '../quality-agent-contracts'

class AgentRunContextDto {
  @IsString()
  @MaxLength(100)
  routeName!: string

  @IsIn([...FA_WORKSHOP_KEYS, '全部'])
  workshopKey!: AgentRunContext['workshopKey']

  @IsInt()
  @Min(0)
  @Max(12)
  boardMonth!: number
}

export class CreateAgentRunDto {
  @IsUUID()
  conversationId!: string

  @IsUUID()
  clientRequestId!: string

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  message!: string

  @IsDefined()
  @ValidateNested()
  @Type(() => AgentRunContextDto)
  context!: AgentRunContextDto
}
