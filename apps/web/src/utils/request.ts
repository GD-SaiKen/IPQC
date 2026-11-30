import axios from 'axios'
import type { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios'

import { msgError, msgSuccess } from './feedback'
import { notifySessionExpired } from '@/stores/auth'

const SUCCESS_CODE = 200

export interface RequestOptions {
  showSuccess?: boolean
  successMessage?: string
  showError?: boolean
  errorMessage?: string
  sessionExpiredOn401?: boolean
}

declare module 'axios' {
  export interface AxiosRequestConfig {
    requestOptions?: RequestOptions
  }
}

export interface ApiFailure extends Error {
  code: number
  msg: string
}

interface ApiEnvelope<T> {
  code: number
  data: T
  msg: string
  message?: string
}

function isEnvelope(body: unknown): body is ApiEnvelope<unknown> {
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    'msg' in body &&
    'data' in body
  )
}

function fallbackMessage(code: number): string {
  if (code === 0) {
    return '网络异常，请检查网络后重试'
  }
  if (code === 401) {
    return '请先登录'
  }
  return '请求失败'
}

function messageForStatus(code: number): string {
  if (code === 401) return '请先登录'
  if (code === 403) return '没有权限'
  if (code === 404) return '资源不存在'
  if (code === 409) return '数据冲突，请刷新后重试'
  if (code >= 500) return '服务器繁忙，请稍后重试'
  return '请求失败'
}

function msgForStatus(code: number): string {
  if (code === 401) return 'unauthorized'
  if (code === 403) return 'forbidden'
  if (code === 404) return 'not_found'
  if (code === 409) return 'conflict'
  if (code >= 500) return 'internal_error'
  return code === 0 ? 'network_error' : 'bad_request'
}

function toMessage(value: unknown): string {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string').join('；').trim()
  }
  return typeof value === 'string' ? value.trim() : ''
}

export function resolveFailureMessage(code: number, message?: string, msg?: string): string {
  return toMessage(message) || toMessage(msg) || fallbackMessage(code)
}

export function normalizeFailure(code: number, body: unknown): { code: number; msg: string; message: string } {
  const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
  const normalizedCode = typeof record.code === 'number' ? record.code : code
  const msg = typeof record.msg === 'string' && record.msg.trim() ? record.msg : msgForStatus(normalizedCode)
  const rawMessage = toMessage(record.message ?? record.error)
  const message = normalizedCode >= 500 ? messageForStatus(normalizedCode) : rawMessage || messageForStatus(normalizedCode)
  return { code: normalizedCode, msg, message }
}

function reportFailure(
  code: number,
  msg: string,
  message: string,
  options: RequestOptions,
): ApiFailure {
  const finalMessage = toMessage(options.errorMessage) || resolveFailureMessage(code, message, msg)
  if (options.showError !== false) {
    msgError(finalMessage)
  }
  const error = new Error(finalMessage) as ApiFailure
  error.code = code
  error.msg = msg
  return error
}

const client = axios.create({
  baseURL: '/api',
  timeout: 60_000,
  withCredentials: true,
})

client.interceptors.response.use(
  (response: AxiosResponse) => {
    const options: RequestOptions = response.config.requestOptions ?? {}
    const body = response.data
    if (!isEnvelope(body)) {
      return response
    }
    if (body.code !== SUCCESS_CODE) {
      if (body.code === 401 && options.sessionExpiredOn401 !== false && body.msg !== 'data_hub_unauthorized') {
        notifySessionExpired()
      }
      const failure = normalizeFailure(body.code, body)
      throw reportFailure(failure.code, failure.msg, failure.message, options)
    }
    if (options.showSuccess) {
      msgSuccess(toMessage(options.successMessage) || toMessage(body.message) || '操作成功')
    }
    response.data = body.data
    return response
  },
  (error: AxiosError) => {
    const options: RequestOptions = error.config?.requestOptions ?? {}
    if (!error.response) {
      throw reportFailure(0, 'network_error', fallbackMessage(0), options)
    }
    const body = error.response.data
    if (isEnvelope(body)) {
      if (body.code === 401 && options.sessionExpiredOn401 !== false && body.msg !== 'data_hub_unauthorized') {
        notifySessionExpired()
      }
      const failure = normalizeFailure(body.code, body)
      throw reportFailure(failure.code, failure.msg, failure.message, options)
    }
    const failure = normalizeFailure(error.response.status, body)
    throw reportFailure(failure.code, failure.msg, failure.message, options)
  },
)

function mergeOptions(config?: AxiosRequestConfig): AxiosRequestConfig {
  return {
  ...config,
    requestOptions: {
      showSuccess: false,
      showError: true,
      sessionExpiredOn401: true,
      ...config?.requestOptions,
    },
  }
}

export const request = {
  isUnauthorized(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as ApiFailure).code === 401
  },
  isDataHubUnauthorized(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      'msg' in error &&
      (error as ApiFailure).code === 401 &&
      (error as ApiFailure).msg === 'data_hub_unauthorized'
    )
  },
  async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const res = await client.get<T>(url, mergeOptions(config))
    return res.data
  },
  async post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = await client.post<T>(url, data, mergeOptions(config))
    return res.data
  },
  async patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = await client.patch<T>(url, data, mergeOptions(config))
    return res.data
  },
  async put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    const res = await client.put<T>(url, data, mergeOptions(config))
    return res.data
  },
  async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const res = await client.delete<T>(url, mergeOptions(config))
    return res.data
  },
}
