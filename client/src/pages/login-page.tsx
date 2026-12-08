import { AuthShell } from '@/layouts/auth-shell'
import { AuthCard } from '@/components/organisms/auth-card'
import { TextInput } from '@/components/ui/text-input'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { HOME_BY_ROLE } from '@/layouts/protected-route'
import { useAuth, getFrontendRole } from '@/contexts/auth-context'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Going to /login explicitly (e.g. the Back link) always shows the form,
  // even if a session is still stored. The root "/" still redirects when logged in.
  if (user && location.pathname !== '/login') {
    return <Navigate to={HOME_BY_ROLE[getFrontendRole(user.role)]} replace />
  }

  const handleQuickAccess = (role: 'admin' | 'clerk' | 'client') => {
    if (role === 'admin') {
      setUsername('admin')
      setPassword('Tt-bNqaT3Q85mwU')
    } else if (role === 'clerk') {
      setUsername('clerk')
      setPassword('Tt-UbS7w8E7_tGi')
    } else if (role === 'client') {
      navigate('/track')
    }
  }

  // Already logged in: go straight to the right home page.
  // Pressing Enter submits the form on its own, so no extra key handler is needed.
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    if (!username.trim() || !password) {
      setError('Please enter both username and password')
      return
    }

    setLoading(true)

    try {
      const result = await login(username.trim(), password)
      navigate(HOME_BY_ROLE[result.frontendRole], { replace: true })
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setError(err.response.data.message)
      } else if (axios.isAxiosError(err) && !err.response) {
        setError('Cannot reach the server. Check that the backend is running.')
      } else {
        setError('Invalid credentials. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell>
      <AuthCard
        title="Login"
        subtitle="Login as staff"
        titleIcon="Ship"
        infoContent={
          <div className="text-xs text-white/60">
            Use your assigned credentials to access the portal.
          </div>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <TextInput
            label="Username"
            variant="auth"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter Staff User Name"
            autoComplete="username"
            disabled={loading}
          />

          <TextInput
            label="Password"
            variant="auth"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter Password"
            autoComplete="current-password"
            disabled={loading}
          >
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-textMuted hover:text-white transition-colors"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              <Icon name={showPassword ? 'EyeOff' : 'Eye'} size="md" aria-hidden="true" />
            </button>
          </TextInput>

          <p className="text-sm text-white/60 text-center">
            Forgot password? Contact administrator
          </p>

          {import.meta.env.VITE_DEMO_MODE === 'true' && (
            <p className="text-sm text-white/60 text-center">
              Demo mode: staff / staff123 or exec / exec123
            </p>
          )}

          {error && (
            <div className="p-3 bg-error/20 border border-error rounded-[var(--radius-control)] text-sm text-error" role="alert">
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="full-width"
            loading={loading}
            disabled={loading}
          >
            Sign In
          </Button>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-[11px] text-white/40 mb-3 text-center uppercase tracking-[0.2em] font-semibold">
              Quick Demo Access
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('admin')}
                className="h-11 text-xs font-semibold rounded-xl bg-white/5 border-white/10 hover:bg-white/10"
              >
                Exec
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('clerk')}
                className="h-11 text-xs font-semibold rounded-xl bg-white/5 border-white/10 hover:bg-white/10"
              >
                Admin Clerk
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('client')}
                className="h-11 text-xs font-semibold rounded-xl bg-white/5 border-white/10 hover:bg-white/10"
              >
                Client
              </Button>
            </div>
          </div>
        </form>
      </AuthCard>
    </AuthShell>
  )
}
