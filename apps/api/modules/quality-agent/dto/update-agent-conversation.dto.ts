import { Equals, IsOptional, IsUUID } from 'class-validator'

export class UpdateAgentConversationDto {
  @IsOptional()
  @Equals(true)
  selected?: true | null

  @IsOptional()
  @IsUUID()
  referencedRowId?: string | null
}
