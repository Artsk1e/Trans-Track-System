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
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to={HOME_BY_ROLE[getFrontendRole(user.role)]} replace />

  // Quick fill (DEV ONLY): populates the username & password fields from gitignored
  // client/.env.local so the user can review and press Sign In manually.
  // Stripped completely from production builds by Vite (import.meta.env.DEV === false).
  const quickAccounts = import.meta.env.DEV
    ? {
        exec: {
          username: (import.meta.env.VITE_DEV_EXEC_USERNAME as string | undefined) ?? '',
          password: (import.meta.env.VITE_DEV_EXEC_PASSWORD as string | undefined) ?? '',
        },
        admin: {
          username: (import.meta.env.VITE_DEV_ADMIN_USERNAME as string | undefined) ?? '',
          password: (import.meta.env.VITE_DEV_ADMIN_PASSWORD as string | undefined) ?? '',
        },
      }
    : null
  const hasQuickFill = Boolean(
    quickAccounts &&
      ((quickAccounts.exec.username && quickAccounts.exec.password) ||
        (quickAccounts.admin.username && quickAccounts.admin.password))
  )

  const handleQuickFill = (key: 'exec' | 'admin') => {
    const account = quickAccounts?.[key]
    if (!account) return
    setError('')
    setUsername(account.username)
    setPassword(account.password)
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
      if (axios.isAxiosError(err) && (err.response?.data?.message || err.response?.data?.error)) {
        setError((err.response?.data?.message || err.response?.data?.error) as string)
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

          <div className="mt-6 border-t border-white/10 pt-6">
            {hasQuickFill && (
              <>
                <p className="mb-3 text-center text-xs font-semibold uppercase tracking-[0.18em] text-white/40">
                  Quick fill credentials (dev only)
                </p>
                <div className="mb-3 grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading}
                    onClick={() => handleQuickFill('exec')}
                    className="border-white/15 bg-white/5 text-xs text-white hover:border-white/25 hover:bg-white/15"
                  >
                    Executive
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading}
                    onClick={() => handleQuickFill('admin')}
                    className="border-white/15 bg-white/5 text-xs text-white hover:border-white/25 hover:bg-white/15"
                  >
                    Admin
                  </Button>
                </div>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate('/track')}
              className="w-full border-white/15 bg-white/5 text-white hover:border-white/25 hover:bg-white/15"
            >
              Track your shipment as a client
            </Button>
          </div>
        </form>
      </AuthCard>
    </AuthShell>
  )
}
