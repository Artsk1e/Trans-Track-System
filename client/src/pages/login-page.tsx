import { AuthShell } from '@/layouts/auth-shell'
import { AuthCard } from '@/components/organisms/auth-card'
import { TextInput } from '@/components/ui/text-input'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { HOME_BY_ROLE } from '@/layouts/protected-route'
import { useAuth, getFrontendRole } from '@/contexts/auth-context'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import axios from 'axios'

export function LoginPage() {
  const { user, login, demoLogin } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to={HOME_BY_ROLE[getFrontendRole(user.role)]} replace />

  // Bypasses the API entirely and drops straight into the UI with a demo user.
  const handleBypass = (role: 'EXECUTIVE' | 'ADMIN' | 'GATE_CLERK' = 'EXECUTIVE') => {
    demoLogin(role)
    navigate(HOME_BY_ROLE[role], { replace: true })
  }

  const handleQuickAccess = (role: 'exec' | 'clerk' | 'client') => {
    if (role === 'exec') {
      handleBypass('EXECUTIVE')
    } else if (role === 'clerk') {
      // "Admin Clerk" gets the administrator account so every module is visible.
      demoLogin('ADMIN')
      navigate('/waybills', { replace: true })
    } else {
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
        className="mx-auto max-w-[540px]"
        title="Login"
        subtitle="Sign in to your staff account"
        titleIcon="Ship"
        infoContent={
          <span>Use the credentials assigned to you by the administrator to access the portal.</span>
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

          <p className="text-center text-sm text-white/55">
            Forgot password? Contact your administrator.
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
            className="bg-brandYellow text-navy shadow-[0_10px_25px_-12px_rgba(255,216,27,0.9)] hover:bg-brandYellow/90"
          >
            Sign In
          </Button>

          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => handleBypass('EXECUTIVE')}
            className="w-full border-brandYellow/50 bg-brandYellow/10 text-brandYellow hover:border-brandYellow hover:bg-brandYellow/20"
          >
            Quick Bypass &rarr; Open Dashboard
          </Button>

          <div className="mt-6 border-t border-white/10 pt-6">
            <p className="mb-3 text-center text-xs font-semibold uppercase tracking-[0.18em] text-white/40">
              Quick Demo Access
            </p>
            <div className="grid grid-cols-3 gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('exec')}
                className="border-white/15 bg-white/5 text-xs text-white hover:border-white/25 hover:bg-white/15"
              >
                Exec
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('clerk')}
                className="border-white/15 bg-white/5 text-xs text-white hover:border-white/25 hover:bg-white/15"
              >
                Admin Clerk
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickAccess('client')}
                className="border-white/15 bg-white/5 text-xs text-white hover:border-white/25 hover:bg-white/15"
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
