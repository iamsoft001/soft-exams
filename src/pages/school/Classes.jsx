import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'

export default function Classes() {
  const { profile } = useAuth()
  const [classes, setClasses] = useState([])
  const [name, setName] = useState('')
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('classes').select('id, name, class_members(count)').order('name')
    setClasses(data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const add = async (e) => {
    e.preventDefault(); setMsg(null)
    const { error } = await supabase.from('classes').insert({ name: name.trim(), organisation_id: profile.organisation_id })
    if (error) return setMsg(error.code === '23505' ? 'That class already exists.' : 'Could not create class.')
    setName(''); load()
  }
  const remove = async (c) => {
    if (!window.confirm(`Delete class "${c.name}"? Students stay registered but leave this class.`)) return
    await supabase.from('classes').delete().eq('id', c.id); load()
  }
  return (
    <AppShell title="Classes">
      <form onSubmit={add} className="card mb-4 flex flex-col gap-3 sm:flex-row">
        <input className="input" required placeholder="e.g. SS3 Science" value={name} onChange={e => setName(e.target.value)} />
        <button className="btn-primary sm:w-40">Add class</button>
      </form>
      {msg && <p className="mb-3 text-sm text-red-600">{msg}</p>}
      <div className="card divide-y">
        {classes.length === 0 && <p className="text-sm text-slate-600">No classes yet.</p>}
        {classes.map(c => (
          <div key={c.id} className="flex items-center justify-between py-3">
            <div><div className="font-medium text-navy">{c.name}</div>
              <div className="text-xs text-slate-500">{c.class_members?.[0]?.count ?? 0} members</div></div>
            <button onClick={() => remove(c)} className="text-sm text-red-600 hover:underline">Delete</button>
          </div>
        ))}
      </div>
    </AppShell>
  )
}
