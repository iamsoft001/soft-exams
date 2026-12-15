import { useState } from 'react'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'

const STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara']

export default function Profile() {
  const { session, profile } = useAuth()
  const [f, setF] = useState({ full_name: profile?.full_name || '', phone: '', state: '', target_exam: '' })
  const [loaded, setLoaded] = useState(false)
  const [msg, setMsg] = useState(null)
  const [pw, setPw] = useState('')

  if (!loaded && profile) {
    setLoaded(true)
    supabase.from('profiles').select('full_name, phone, state, target_exam').eq('id', profile.id).single()
      .then(({ data }) => data && setF({ full_name: data.full_name || '', phone: data.phone || '', state: data.state || '', target_exam: data.target_exam || '' }))
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault(); setMsg(null)
    const { error } = await supabase.from('profiles').update({
      full_name: f.full_name.trim(), phone: f.phone.trim() || null,
      state: f.state || null, target_exam: f.target_exam || null
    }).eq('id', profile.id)
    setMsg(error ? { t: 'err', m: 'Could not save your profile.' } : { t: 'ok', m: 'Profile updated. Refresh to see the new name in the header.' })
  }
  const changePw = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setMsg({ t: 'err', m: 'Password must be at least 8 characters.' })
    const { error } = await supabase.auth.updateUser({ password: pw })
    setPw('')
    setMsg(error ? { t: 'err', m: error.message } : { t: 'ok', m: 'Password changed.' })
  }

  return (
    <AppShell title="My profile">
      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={save} className="card space-y-4">
          <div><label className="label">Full name</label><input className="input" required value={f.full_name} onChange={set('full_name')} /></div>
          <div><label className="label">Email</label><input className="input bg-slate-50" disabled value={session?.user?.email || ''} /></div>
          <div><label className="label">Phone</label><input className="input" type="tel" value={f.phone} onChange={set('phone')} /></div>
          <div><label className="label">State</label>
            <select className="input" value={f.state} onChange={set('state')}>
              <option value="">Select state</option>{STATES.map(s => <option key={s}>{s}</option>)}
            </select></div>
          <div><label className="label">Examination I am preparing for</label>
            <select className="input" value={f.target_exam} onChange={set('target_exam')}>
              <option value="">Not decided</option><option>JAMB</option><option>WAEC</option><option>NECO</option>
            </select></div>
          <button className="btn-primary">Save profile</button>
        </form>
        <form onSubmit={changePw} className="card h-fit space-y-4">
          <h2 className="font-semibold text-navy">Change password</h2>
          <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw} onChange={e => setPw(e.target.value)} />
          <button className="btn-ghost">Update password</button>
        </form>
      </div>
      {msg && <p className={`mt-4 text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.m}</p>}
    </AppShell>
  )
}
