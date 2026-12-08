import { createContext, useContext, useState, useCallback, useMemo } from 'react'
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

// Keep UI authorization aligned with the backend's three distinct roles.
export const getFrontendRole = (backendRole: User['role']): FrontendRole => backendRole

// DEMO ACCOUNTS: only active when VITE_DEMO_MODE=true (put it in client/.env.local, which is not committed).
// They let you click through the screens without the backend. Remove once the real login is connected.
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true'
const DEMO_ACCOUNTS = new Map<string, { password: string; user: User }>([
  ['staff', { password: 'staff123', user: { user_id: 'demo-staff', username: 'staff', first_name: 'Demo', last_name: 'Staff', role: 'GATE_CLERK' } }],
  ['exec', { password: 'exec123', user: { user_id: 'demo-exec', username: 'exec', first_name: 'Demo', last_name: 'Executive', role: 'EXECUTIVE' } }],
])

// Frontend-only demo users used by the "quick bypass" buttons. These let the
// UI be explored when the API/seed data is unavailable. The backend still
// validates the token on every real request, so this bypasses routing only.
const BYPASS_USERS: Record<User['role'], User> = {
  ADMIN: { user_id: 'demo-admin', username: 'admin', first_name: 'Demo', last_name: 'Administrator', role: 'ADMIN' },
  EXECUTIVE: { user_id: 'demo-exec', username: 'exec', first_name: 'Demo', last_name: 'Executive', role: 'EXECUTIVE' },
  GATE_CLERK: { user_id: 'demo-clerk', username: 'clerk', first_name: 'Demo', last_name: 'Gate Clerk', role: 'GATE_CLERK' },
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [user, setUser] = useState<User | null>(() => (getStoredToken() ? getStoredUser() : null))

  // Token and user are restored above, so there is nothing to wait for.
  const loading = false

  const login = useCallback(async (username: string, password: string) => {
    if (DEMO_MODE) {
      const demo = DEMO_ACCOUNTS.get(username.trim().toLowerCase())
      if (demo && demo.password === password) {
        localStorage.setItem(TOKEN_KEY, 'demo-token')
        localStorage.setItem(USER_KEY, JSON.stringify(demo.user))
        setToken('demo-token')
        setUser(demo.user)
        return { success: true, user: demo.user, frontendRole: getFrontendRole(demo.user.role) }
      }
    }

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

  const demoLogin = useCallback((role: User['role']) => {
    const demoUser = BYPASS_USERS[role]
    localStorage.setItem(TOKEN_KEY, 'demo-token')
    localStorage.setItem(USER_KEY, JSON.stringify(demoUser))
    setToken('demo-token')
    setUser(demoUser)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setToken(null)
    setUser(null)
  }, [])

  const value = useMemo(() => ({
    user,
    token,
    loading,
    login,
    demoLogin,
    logout
  }), [user, token, loading, login, demoLogin, logout])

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
