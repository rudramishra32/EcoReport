import type { AdminUser, Report, User, ReportStatus } from './types'

// Use VITE_API_BASE_URL when targeting a separate backend origin, otherwise connect same-origin.
const rawBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '')
const isLocalApi4000 = /^https?:\/\/(localhost|127\.0\.0\.1):4000$/i.test(rawBase)
const isStandaloneVite = typeof window !== 'undefined' && window.location.port === '5173'
const base = isLocalApi4000 && !isStandaloneVite ? '' : rawBase
const apiConfigured = true
let memoryToken = ''

function getStoredToken(): string {
  return memoryToken
}

function setStoredToken(token?: string) {
  memoryToken = token || ''
}

export { apiConfigured }

export function mediaUrl(path: string | null | undefined) {
  if (!path) return ''
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(path)) return path
  if (/^\/(?:uploads|issues)\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(path)) return `${base}${path}`
  return ''
}

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'X-Requested-With': 'EcoReport',
    ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
  let response: Response
  const method = (init.method || 'GET').toUpperCase()
  const doFetch = () => fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  })
  try {
    response = await doFetch()
  } catch {
    if (method === 'GET') {
      await new Promise(resolve => setTimeout(resolve, 400))
      try {
        response = await doFetch()
      } catch {
        throw new ApiError('Cannot reach the EcoReport server. Check that the backend is running and try again.')
      }
    } else {
      throw new ApiError('Cannot reach the EcoReport server. Check that the backend is running and try again.')
    }
  }
  const contentType = response.headers.get('content-type') || ''
  if (response.status !== 204 && !contentType.toLowerCase().includes('application/json')) {
    throw new ApiError('The API endpoint did not return JSON. Check that the backend server is configured.')
  }
  const data = response.status === 204
    ? null
    : await response.json().catch(() => {
        throw new ApiError('The server returned invalid JSON.')
      })
  if (!response.ok) {
    if (response.status === 401) setStoredToken()
    throw new ApiError(data?.message || data?.error || `Request failed (${response.status}).`, response.status)
  }
  return data as T
}

export const api = {
  health: () => request<{ status: string; mode?: 'demo' | 'private' }>('/api/health'),
  me: () => request<{ user: User }>('/api/auth/me'),
  signup: async (input: { name: string; email: string; password: string }) => {
    const res = await request<{ user: User; token?: string }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(input) })
    if (res.token) setStoredToken(res.token)
    return { user: res.user }
  },
  login: async (input: { email: string; password: string; role: 'user' | 'admin' }) => {
    const res = await request<{ user: User; token?: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify(input) })
    if (res.token) setStoredToken(res.token)
    return { user: res.user }
  },
  logout: async () => {
    setStoredToken()
    return request<void>('/api/auth/logout', { method: 'POST' })
  },
  reports: () => request<{ reports: Report[] }>('/api/reports'),
  adminUsers: () => request<{ users: AdminUser[] }>('/api/admin/users'),
  report: (id: string) => request<{ report: Report }>(`/api/reports/${encodeURIComponent(id)}`),
  createReport: (input: FormData) => request<{ report: Report }>('/api/reports', { method: 'POST', body: input }),
  verifyReport: (id: string) => request<{ report_id: string; verifications_count: number; verified_by_me: boolean }>(`/api/reports/${encodeURIComponent(id)}/verify`, { method: 'POST' }),
  updateStatus: (id: string, status: ReportStatus, note: string, resolutionPhoto?: File | null) => {
    if (resolutionPhoto) {
      const form = new FormData()
      form.append('status', status)
      form.append('note', note)
      form.append('resolution_photo', resolutionPhoto)
      return request<{ report: Report }>(`/api/reports/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: form })
    }
    return request<{ report: Report }>(`/api/reports/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status, note }) })
  },
  analytics: () => request<{ summary: Record<string, number> }>('/api/analytics/summary'),
}
