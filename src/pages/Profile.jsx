import { useEffect, useState } from 'react'
import AppShell from '../components/AppShell'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'

const STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa',
  'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti',
  'Enugu', 'FCT Abuja', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano',
  'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger',
  'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara'
]

export default function Profile() {
  const { session, profile } = useAuth()

  const [f, setF] = useState({
    full_name: '',
    phone: '',
    state: '',
    target_exam: ''
  })

  const [username, setUsername] = useState('')
  const [currentUsername, setCurrentUsername] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    if (!profile?.id) return

    let active = true

    const load = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, username, phone, state, target_exam')
        .eq('id', profile.id)
        .single()

      if (!active) return

      if (error) {
        setMsg({ t: 'err', m: 'Could not load your profile.' })
      } else if (data) {
        setF({
          full_name: data.full_name || '',
          phone: data.phone || '',
          state: data.state || '',
          target_exam: data.target_exam || ''
        })
        setUsername(data.username || '')
        setCurrentUsername(data.username || '')
      }

      setLoading(false)
    }

    load()

    return () => { active = false }
  }, [profile?.id])

  const setField = (key) => (e) =>
    setF(prev => ({ ...prev, [key]: e.target.value }))

  const saveProfile = async (e) => {
    e.preventDefault()
    setMsg(null)
    setSaving(true)

    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: f.full_name.trim(),
        phone: f.phone.trim() || null,
        state: f.state || null,
        target_exam: f.target_exam || null
      })
      .eq('id', profile.id)

    setSaving(false)

    if (error) {
      setMsg({ t: 'err', m: 'Could not save your profile.' })
    } else {
      setMsg({ t: 'ok', m: 'Personal details updated successfully.' })
    }
  }

  const changeUsername = async (e) => {
    e.preventDefault()
    setMsg(null)

    const clean = username.trim().toLowerCase()

    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setMsg({
        t: 'err',
        m: 'Username must be 3–20 characters using letters, numbers or underscores.'
      })
      return
    }

    if (clean === currentUsername) {
      setMsg({ t: 'err', m: 'You are already using this username.' })
      return
    }

    setSaving(true)

    const { data, error } = await supabase.functions.invoke('change-username', {
      body: { username: clean }
    })

    setSaving(false)

    if (error || data?.error) {
      setMsg({
        t: 'err',
        m: data?.error || 'Could not change username. Please try again.'
      })
      return
    }

    setCurrentUsername(clean)
    setUsername(clean)
    setMsg({
      t: 'ok',
      m: 'Username changed successfully. Use your new username next time you log in.'
    })
  }

  const changePassword = async (e) => {
    e.preventDefault()
    setMsg(null)

    if (!currentPassword || !newPassword || !confirmPassword) {
      setMsg({ t: 'err', m: 'Please fill in all password fields.' })
      return
    }

    if (newPassword.length < 8) {
      setMsg({ t: 'err', m: 'New password must be at least 8 characters.' })
      return
    }

    if (newPassword !== confirmPassword) {
      setMsg({ t: 'err', m: 'The new passwords do not match.' })
      return
    }

    if (currentPassword === newPassword) {
      setMsg({ t: 'err', m: 'Your new password must be different.' })
      return
    }

    setSaving(true)

    // Verify the current password before changing it.
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: session?.user?.email,
      password: currentPassword
    })

    if (verifyError) {
      setSaving(false)
      setMsg({ t: 'err', m: 'Your current password is incorrect.' })
      return
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    })

    setSaving(false)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')

    if (error) {
      setMsg({ t: 'err', m: error.message })
    } else {
      setMsg({ t: 'ok', m: 'Your password has been changed successfully.' })
    }
  }

  if (loading) {
    return (
      <AppShell title="My Account">
        <p className="text-slate-500">Loading account information...</p>
      </AppShell>
    )
  }

  return (
    <AppShell title="My Account">
      <div className="grid gap-5 lg:grid-cols-2">

        {/* Personal Information */}
        <form onSubmit={saveProfile} className="card space-y-4">
          <h2 className="font-semibold text-navy">Personal Information</h2>

          <div>
            <label className="label">Full name</label>
            <input
              className="input"
              required
              value={f.full_name}
              onChange={setField('full_name')}
            />
          </div>

          <div>
            <label className="label">Email address</label>
            <input
              className="input bg-slate-50"
              disabled
              value={session?.user?.email || ''}
            />
          </div>

          <div>
            <label className="label">Account type</label>
            <input
              className="input bg-slate-50"
              disabled
              value={profile?.role?.replace('_', ' ') || ''}
            />
          </div>

          <div>
            <label className="label">Phone number</label>
            <input
              className="input"
              type="tel"
              value={f.phone}
              onChange={setField('phone')}
            />
          </div>

          <div>
            <label className="label">State</label>
            <select
              className="input"
              value={f.state}
              onChange={setField('state')}
            >
              <option value="">Select state</option>
              {STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {profile?.role === 'student' && (
            <div>
              <label className="label">Examination I am preparing for</label>
              <select
                className="input"
                value={f.target_exam}
                onChange={setField('target_exam')}
              >
                <option value="">Not decided</option>
                <option value="JAMB">JAMB</option>
                <option value="WAEC">WAEC</option>
                <option value="NECO">NECO</option>
              </select>
            </div>
          )}

          <button className="btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save personal information'}
          </button>
        </form>

        {/* Username */}
        <form onSubmit={changeUsername} className="card space-y-4 h-fit">
          <h2 className="font-semibold text-navy">Change Username</h2>

          <p className="text-sm text-slate-500">
            Your username is used to log into SOFT EXAMS. Changing it will not change your email address.
          </p>

          <div>
            <label className="label">Current username</label>
            <input
              className="input bg-slate-50"
              disabled
              value={currentUsername}
            />
          </div>

          <div>
            <label className="label">New username</label>
            <input
              className="input"
              required
              minLength={3}
              maxLength={20}
              pattern="[a-zA-Z0-9_]+"
              autoComplete="username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="Enter a new username"
            />
            <p className="mt-1 text-xs text-slate-500">
              3–20 characters. Letters, numbers and underscores only.
            </p>
          </div>

          <button className="btn-primary" disabled={saving}>
            {saving ? 'Updating...' : 'Change username'}
          </button>
        </form>

        {/* Password */}
        <form onSubmit={changePassword} className="card space-y-4 h-fit">
          <h2 className="font-semibold text-navy">Change Password</h2>

          <div>
            <label className="label">Current password</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
            />
          </div>

          <div>
            <label className="label">New password</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
            />
          </div>

          <div>
            <label className="label">Confirm new password</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
            />
          </div>

          <button className="btn-primary" disabled={saving}>
            {saving ? 'Updating...' : 'Change password'}
          </button>
        </form>

      </div>

      {msg && (
        <p className={`mt-5 text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
          {msg.m}
        </p>
      )}
    </AppShell>
  )
}