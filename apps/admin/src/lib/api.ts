import { supabase } from './supabase'

const API_URL = import.meta.env.VITE_API_URL

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('No hay sesión activa')
  return { Authorization: `Bearer ${token}` }
}

async function handle(res: Response) {
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`${res.status} ${res.statusText}: ${body}`)
  }
  if (res.status === 204) return null
  return res.json()
}

export const api = {
  async get(path: string) {
    const headers = await authHeaders()
    return handle(await fetch(`${API_URL}${path}`, { headers }))
  },

  async post(path: string, body: unknown) {
    const headers = await authHeaders()
    return handle(
      await fetch(`${API_URL}${path}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    )
  },

  async patch(path: string, body: unknown) {
    const headers = await authHeaders()
    return handle(
      await fetch(`${API_URL}${path}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    )
  },

  async delete(path: string) {
    const headers = await authHeaders()
    return handle(await fetch(`${API_URL}${path}`, { method: 'DELETE', headers }))
  },

  // Sin Content-Type explícito: el navegador arma el boundary del multipart.
  async uploadFile(path: string, file: File) {
    const headers = await authHeaders()
    const formData = new FormData()
    formData.append('file', file)
    return handle(
      await fetch(`${API_URL}${path}`, { method: 'POST', headers, body: formData })
    )
  },
}
