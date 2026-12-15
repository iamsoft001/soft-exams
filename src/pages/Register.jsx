import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from './AuthLayout'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'

export default function Register() {
  const { signUp } = useAuth()

  const [f, setF] = useState({
    name: '',
    email: '',
    password: '',
    confirm: ''
  })

  const [msg, setMsg] = useState(null)
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const set = (k) => (e) =>
    setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setMsg(null)
    setUsername('')

    if (f.password.length < 8) {
      return setMsg({
        type: 'err',
        text: 'Password must be at least 8 characters.'
      })
    }

    if (f.password !== f.confirm) {
      return setMsg({
        type: 'err',
        text: 'Passwords do not match.'
      })
    }

    setBusy(true)

    try {
      const { data, error } = await signUp(
        f.email.trim(),
        f.password,
        f.name.trim()
      )

      if (error) throw error

      // Retrieve username when registration creates an active session
      if (data?.session && data?.user) {
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', data.user.id)
          .single()

        if (!profileError && profile?.username) {
          setUsername(profile.username)
        }
      }

      setMsg({
        type: 'ok',
        text: data?.session
          ? 'Your account has been created successfully!'
          : 'Account created. Check your email to confirm your account, then log in with your email.'
      })

      setF({
        name: '',
        email: '',
        password: '',
        confirm: ''
      })
      setShowPassword(false)
      setShowConfirm(false)

    } catch (error) {
      setMsg({
        type: 'err',
        text: error.message || 'Registration failed. Please try again.'
      })
    } finally {
      setBusy(false)
    }
  }

  const copyUsername = async () => {
    try {
      await navigator.clipboard.writeText(username)
      setMsg({
        type: 'ok',
        text: 'Username copied successfully. Keep it safe!'
      })
    } catch {
      setMsg({
        type: 'err',
        text: 'Unable to copy. Please write down your username.'
      })
    }
  }

  return (
    <AuthLayout title="Create student account">
      <form onSubmit={submit} className="space-y-4">

        <div>
          <label className="label">Full name</label>
          <input
            className="input"
            required
            value={f.name}
            onChange={set('name')}
            autoComplete="name"
          />
        </div>

        <div>
          <label className="label">Email</label>
          <input
            className="input"
            type="email"
            required
            value={f.email}
            onChange={set('email')}
            autoComplete="email"
          />
        </div>

        <div>
          <label className="label">Password</label>
          <div className="relative">
            <input
              className="input pr-20"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={f.password}
              onChange={set('password')}
              autoComplete="new-password"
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

        <div>
          <label className="label">Confirm password</label>
          <div className="relative">
            <input
              className="input pr-20"
              type={showConfirm ? 'text' : 'password'}
              required
              value={f.confirm}
              onChange={set('confirm')}
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(value => !value)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              aria-pressed={showConfirm}
              className="absolute inset-y-0 right-3 text-sm font-medium text-royal hover:underline"
            >
              {showConfirm ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {msg && (
          <p className={`text-sm ${
            msg.type === 'ok'
              ? 'text-green-700'
              : 'text-red-600'
          }`}>
            {msg.text}
          </p>
        )}

        {username && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-4 space-y-2">
            <p className="font-semibold text-green-800">
              Your SOFT EXAMS username
            </p>

            <p className="text-xl font-bold text-green-900">
              {username}
            </p>

            <button
              type="button"
              onClick={copyUsername}
              className="btn-primary w-full"
            >
              Copy username
            </button>

            <p className="text-xs text-green-800">
              Save this username. You can use it to log in to SOFT EXAMS.
            </p>
          </div>
        )}

        <button
          className="btn-primary w-full"
          disabled={busy}
        >
          {busy ? 'Creating account...' : 'Create account'}
        </button>

      </form>

      <p className="mt-4 text-sm text-slate-600">
        Already registered?{' '}
        <Link to="/login" className="text-royal hover:underline">
          Log in
        </Link>
      </p>

      <p className="mt-2 text-xs text-slate-500">
        Registering a school?{' '}
        <Link to="/register-school" className="text-royal hover:underline">
          Register your school
        </Link>.
      </p>
    </AuthLayout>
  )
}
