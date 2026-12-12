import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react'
import axios from 'axios'
import type { User, AuthContextType, FrontendRole } from '@/types/auth'

interface LoginResponse {
  success: boolean
  message: string
  token: string
  user: User
}

const TOKEN_KEY = 'auth_token'
const USER_KEY = 'auth_user'

const AuthContext = createContext<AuthContextType | null>(null)

const getStoredToken = (): string | null => {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(TOKEN_KEY)
}

// Restores the logged-in user after a page refresh (the token alone is not enough).
const getStoredUser = (): User | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

// Consolidate roles in the UI: legacy GATE_CLERK accounts operate as ADMIN.
export const getFrontendRole = (backendRole: User['role']): FrontendRole =>
  backendRole === 'GATE_CLERK' ? 'ADMIN' : backendRole

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [user, setUser] = useState<User | null>(() => (getStoredToken() ? getStoredUser() : null))

  // Token and user are restored above, so there is nothing to wait for.
  const loading = false

  const login = useCallback(async (username: string, password: string) => {
    const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
    const response = await axios.post<LoginResponse>(`${API_BASE_URL}/auth/login`, {
      username,
      password
    })

    if (response.data.success) {
      const { token: newToken, user: newUser } = response.data
      localStorage.setItem(TOKEN_KEY, newToken)
      localStorage.setItem(USER_KEY, JSON.stringify(newUser))
      setToken(newToken)
      setUser(newUser)
      return { success: true, user: newUser, frontendRole: getFrontendRole(newUser.role) }
    } else {
      throw new Error(response.data.message || 'Login failed')
    }
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setToken(null)
    setUser(null)
  }, [])

  // Expired or revoked tokens must not leave the UI in a half-signed-in state:
  // clear the session and send the user to the login page on any non-login 401.
  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        const isAuthError = axios.isAxiosError(error) && error.response?.status === 401
        const requestUrl = axios.isAxiosError(error) ? error.config?.url ?? '' : ''
        if (isAuthError && !requestUrl.includes('/auth/login') && getStoredToken()) {
          localStorage.removeItem(TOKEN_KEY)
          localStorage.removeItem(USER_KEY)
          setToken(null)
          setUser(null)
          if (window.location.pathname !== '/login') {
            window.location.assign('/login')
          }
        }
        return Promise.reject(error)
      }
    )
    return () => axios.interceptors.response.eject(interceptorId)
  }, [])

  const value = useMemo(() => ({
    user,
    token,
    loading,
    login,
    logout
  }), [user, token, loading, login, logout])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
