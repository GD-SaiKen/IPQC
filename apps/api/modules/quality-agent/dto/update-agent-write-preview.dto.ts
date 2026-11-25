import { IsIn } from 'class-validator'

export class UpdateAgentWritePreviewDto {
  @IsIn(['confirm', 'cancel'])
  decision!: 'confirm' | 'cancel'
}