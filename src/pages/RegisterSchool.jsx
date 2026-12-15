import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from './AuthLayout'
import { useAuth } from '../auth/AuthContext'

export default function RegisterSchool() {
  const { signUpSchool } = useAuth()
  const [f, setF] = useState({ schoolName: '', address: '', phone: '', fullName: '', email: '', password: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault(); setMsg(null)
    if (f.password.length < 8) return setMsg({ t: 'err', m: 'Password must be at least 8 characters.' })
    setBusy(true)
    const { error } = await signUpSchool({ ...f, email: f.email.trim() })
    setBusy(false)
    setMsg(error ? { t: 'err', m: error.message } : { t: 'ok', m: 'School registered. Check your email to confirm, then log in.' })
  }
  const field = (k, label, type = 'text', req = true) => (
    <div><label className="label">{label}</label><input className="input" type={type} required={req} value={f[k]} onChange={set(k)} /></div>
  )
  return (
    <AuthLayout title="Register your school">
      <form onSubmit={submit} className="space-y-4">
        {field('schoolName', 'School name')}
        {field('address', 'Address', 'text', false)}
        {field('phone', 'School phone', 'tel', false)}
        {field('fullName', 'Administrator full name')}
        {field('email', 'Administrator email', 'email')}
        {field('password', 'Password', 'password')}
        {msg && <p className={`text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.m}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Registering…' : 'Register school'}</button>
      </form>
      <p className="mt-4 text-sm"><Link to="/login" className="text-royal hover:underline">Back to log in</Link></p>
    </AuthLayout>
  )
}
