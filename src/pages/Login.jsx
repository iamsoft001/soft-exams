import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import AuthLayout from './AuthLayout'
import { useAuth, homeFor } from '../auth/AuthContext'
import { isConfigured } from '../lib/supabase'

export default function Login() {
  const { signIn, resetPassword, session, profile } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  if (session && profile) {
    return <Navigate to={homeFor(profile.role)} replace />
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)

    try {
      const { error } = await signIn(email.trim(), password)

      if (error) {
        setMsg({
          type: 'err',
          text: 'Incorrect email or password.'
        })
      }
    } catch (error) {
      setMsg({
        type: 'err',
        text: error.message || 'Unable to sign in. Please try again.'
      })
    } finally {
      setBusy(false)
    }
  }

  const forgot = async () => {
    if (!email.includes('@')) {
      setMsg({
        type: 'err',
        text: 'Enter your email address first (usernames cannot reset by email; ask your school).'
      })
      return
    }

    const { error } = await resetPassword(email.trim())

    setMsg(
      error
        ? { type: 'err', text: error.message }
        : { type: 'ok', text: 'Password reset link sent. Check your email.' }
    )
  }

  return (
    <AuthLayout title="Log in">
      {!isConfigured && (
        <p className="mb-3 rounded bg-amber-50 p-2 text-xs text-amber-800">
          Supabase is not configured. Copy .env.example to .env and add your project keys.
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Email or username</label>
          <input
            className="input"
            type="text"
            required
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Password</label>
          <div className="relative">
            <input
              className="input pr-20"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPassword(value => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-3 text-sm font-medium text-royal hover:underline"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {msg && (
          <p className={`text-sm ${msg.type === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
            {msg.text}
          </p>
        )}

        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Log in'}
        </button>
      </form>

      <div className="mt-4 flex justify-between text-sm">
        <button onClick={forgot} className="text-royal hover:underline">
          Forgot password?
        </button>
        <Link to="/register" className="text-royal hover:underline">
          Create account
        </Link>
      </div>
    </AuthLayout>
  )
}
