import { describe, expect, it } from 'vitest'

import { normalizeFailure, resolveFailureMessage } from '@/utils/request'

describe('request failure normalization', () => {
  it('uses fallback when the server message fields are blank', () => {
    expect(resolveFailureMessage(400, '', '   ')).toBe('请求失败')
    expect(resolveFailureMessage(0, '', '')).toBe('网络异常，请检查网络后重试')
  })

  it('normalizes a non-envelope HTTP body into a stable API failure', () => {
    expect(normalizeFailure(422, { statusCode: 422, message: ['名称不能为空', '名称重复'] })).toEqual({
      code: 422,
      msg: 'bad_request',
      message: '名称不能为空；名称重复',
    })
  })

  it('does not expose server error details for unexpected failures', () => {
    expect(normalizeFailure(500, { statusCode: 500, message: 'Prisma stack details' })).toEqual({
      code: 500,
      msg: 'internal_error',
      message: '服务器繁忙，请稍后重试',
    })
  })
})
