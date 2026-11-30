import { BadRequestException, InternalServerErrorException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'

import { HttpExceptionFilter } from '../common/http-exception.filter'

function createHost() {
  let envelope: unknown
  const response = {
    headersSent: false,
    status: (_status: number) => ({ json: (value: unknown) => { envelope = value } }),
    end: () => undefined,
  }
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'GET', path: '/api/example' }),
    }),
    getEnvelope: () => envelope,
  }
}

describe('HttpExceptionFilter', () => {
  it('returns a stable envelope for validation arrays', () => {
    const host = createHost()
    new HttpExceptionFilter().catch(new BadRequestException({ message: ['名称不能为空', '名称重复'] }), host as never)
    expect(host.getEnvelope()).toEqual({
      code: 400,
      data: null,
      msg: 'bad_request',
      message: '名称不能为空；名称重复',
    })
  })

  it('hides details for unexpected server errors', () => {
    const host = createHost()
    new HttpExceptionFilter().catch(new InternalServerErrorException('Prisma stack details'), host as never)
    expect(host.getEnvelope()).toEqual({
      code: 500,
      data: null,
      msg: 'internal_error',
      message: '服务器繁忙，请稍后重试',
    })
  })
})
