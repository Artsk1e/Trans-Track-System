import axios from 'axios'

export const TOKEN_KEY = 'auth_token'

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim()
  if (configured) return configured.replace(/\/+$/, '')

  if (import.meta.env.PROD) {
    throw new Error(
      'Missing VITE_API_URL in production build. Set VITE_API_URL to your deployed API base URL (e.g. https://api.example.com/api).'
    )
  }

  return 'http://localhost:5000/api'
}

export const API_BASE_URL = resolveApiBaseUrl()

/** Shared Axios instance for all Trans-Track backend calls. */
export const api = axios.create({
  baseURL: API_BASE_URL,
})

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined' && !config.headers.Authorization) {
    const token = localStorage.getItem(TOKEN_KEY)
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

/** Extract a user-facing error message from an Axios/API error response. */
export function getApiErrorMessage(error: unknown, fallback = 'Request failed. Please try again.'): string {
  if (axios.isAxiosError<{ error?: string; message?: string; errors?: Array<{ msg?: string }> }>(error)) {
    const data = error.response?.data
    if (data?.error) return data.error
    if (data?.message) return data.message
    if (Array.isArray(data?.errors) && data.errors[0]?.msg) return data.errors[0].msg
    if (!error.response) return 'Cannot reach the server. Check that the backend is running.'
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}
