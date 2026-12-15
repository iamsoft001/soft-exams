import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import { createOrgUsers, downloadCsv, parseNames, adminAction } from '../../lib/api'

// Shared by the Students and Teachers pages
export default function People({ role, title }) {
  const [rows, setRows] = useState([])
  const [classes, setClasses] = useState([])
  const [classId, setClassId] = useState('')
  const [single, setSingle] = useState('')
  const [bulk, setBulk] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [creds, setCreds] = useState(null)
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('id, full_name, username, created_at')
      .eq('role', role).order('full_name').limit(500)
    setRows(data || [])
  }, [role])
  useEffect(() => { load(); supabase.from('classes').select('id, name').order('name').then(({ data }) => setClasses(data || [])) }, [load])

  const run = async (people) => {
    if (people.length === 0) return setMsg('Nothing to add.')
    setBusy(true); setMsg(null)
    try {
      const out = await createOrgUsers({ role, class_id: classId || null, people })
      setCreds(out.created)
      if (out.failed.length) setMsg(`${out.failed.length} could not be created.`)
      setSingle(''); setBulk(''); load()
    } catch (e) { setMsg(e.message) }
    setBusy(false)
  }
  const reset = async (r) => {
    if (!window.confirm(`Reset the password for ${r.full_name}?`)) return
    try { const out = await adminAction('reset_password', r.id); setCreds([{ full_name: r.full_name, username: r.username, password: out.password }]) }
    catch (e) { setMsg(e.message) }
  }
  const onFile = async (e) => {
    const f = e.target.files[0]; if (f) setBulk(await f.text())
  }
  const shown = rows.filter(r => r.full_name.toLowerCase().includes(search.toLowerCase()) || (r.username || '').includes(search.toLowerCase()))

  return (
    <AppShell title={title}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="font-semibold text-navy">Add {role} </h2>
          <select className="input" value={classId} onChange={e => setClassId(e.target.value)}>
            <option value="">No class</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="flex gap-2">
            <input className="input" placeholder="Full name" value={single} onChange={e => setSingle(e.target.value)} />
            <button className="btn-primary" disabled={busy || !single.trim()} onClick={() => run([{ full_name: single }])}>Add</button>
          </div>
          <div>
            <label className="label">Bulk add: one name per line, or upload a CSV (first column = name)</label>
            <textarea className="input h-28" value={bulk} onChange={e => setBulk(e.target.value)} />
            <div className="mt-2 flex items-center gap-2">
              <input type="file" accept=".csv,.txt" onChange={onFile} className="text-xs" />
              <button className="btn-ghost ml-auto" disabled={busy || !bulk.trim()} onClick={() => run(parseNames(bulk))}>Create accounts</button>
            </div>
          </div>
          {msg && <p className="text-sm text-red-600">{msg}</p>}
        </div>

        {creds && (
          <div className="card">
            <h2 className="font-semibold text-navy">New logins</h2>
            <p className="mt-1 text-xs text-amber-700">Passwords are shown only now. Download or print them before leaving this page.</p>
            <div className="mt-3 max-h-56 overflow-auto text-sm">
              {creds.map((c, i) => <div key={i} className="flex justify-between border-b py-1"><span>{c.full_name}</span><code>{c.username} / {c.password}</code></div>)}
            </div>
            <button className="btn-gold mt-3" onClick={() => downloadCsv('new-logins.csv', [['Name', 'Username', 'Temporary password'], ...creds.map(c => [c.full_name, c.username, c.password])])}>Download CSV</button>
          </div>
        )}
      </div>

      <div className="card mt-4 overflow-x-auto">
        <input className="input mb-3 max-w-xs" placeholder="Search name or username" value={search} onChange={e => setSearch(e.target.value)} />
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Name</th><th>Username</th><th>Added</th><th></th></tr></thead>
          <tbody>
            {shown.map(r => <tr key={r.id} className="border-t"><td className="py-2">{r.full_name}</td><td>{r.username}</td><td>{new Date(r.created_at).toLocaleDateString()}</td><td><button className="text-xs text-royal hover:underline" onClick={() => reset(r)}>Reset password</button></td></tr>)}
          </tbody>
        </table>
        {shown.length === 0 && <p className="text-sm text-slate-600">No {role}s found.</p>}
      </div>
    </AppShell>
  )
}
