// Every call to the backend goes through `api()`.
// The session cookie is sent automatically by the browser (we never touch it
// in JavaScript, which is the point: scripts can't steal what they can't read).

export class ApiError extends Error {
  status: number
  data: Record<string, unknown>
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.data = data
  }
}

type Options = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal }

export async function api<T = unknown>(path: string, { method = 'GET', body, form, signal }: Options = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    signal,
  })
  if (res.status === 204) return null as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.message || 'Something went wrong', data)
  return data as T
}

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Network problem. Check your connection and try again.'
