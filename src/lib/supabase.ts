import { createClient, type Session } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key)
const base = url || 'http://not-configured.invalid'

/** Matches the placeholder in api/auth.ts. */
const HELD = 'held-in-cookie'
const TOKEN_CALLS = /^(token\?|signup|verify|factors\/[0-9a-f-]+\/(verify|challenge)|logout)/

// Sign-in data lives in memory only. Nothing is written to localStorage or sessionStorage.
const memory = new Map<string, string>()
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
}

function viaServer(path: string, init: RequestInit) {
  const headers = new Headers(init.headers)
  headers.set('x-rx', '1')
  return fetch(`/api/auth?path=${encodeURIComponent(path)}`, { ...init, headers, credentials: 'same-origin' })
}

export const supabase = createClient(base, key || 'not-configured', {
  auth: { storage, persistSession: true },
  global: {
    fetch: (input, init) => {
      const address = input instanceof Request ? input.url : String(input)
      const path = address.startsWith(`${base}/auth/v1/`) ? address.slice(`${base}/auth/v1/`.length) : ''
      return TOKEN_CALLS.test(path) ? viaServer(path, init ?? {}) : fetch(input, init)
    },
  },
})

async function exchange(path: string, refreshToken: string) {
  const response = await viaServer(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
  if (!response.ok) return
  const session = (await response.json()) as Session
  await supabase.auth.setSession(session)
}

/** Signs the person back in after a page load, and moves a token from an email link into the cookie. */
export async function restoreSession() {
  const { data } = await supabase.auth.getSession()
  if (!data.session) await exchange('token?grant_type=refresh_token', HELD)
  else if (data.session.refresh_token !== HELD) await exchange('adopt', data.session.refresh_token)
}

/** Calls a database function and throws its message on failure. */
export async function rpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}
