import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function Health() {
  const [d, setD] = useState(null); const [msg, setMsg] = useState(null)
  const load = () => supabase.rpc('database_health').then(({ data, error }) => error ? setMsg(error.message) : setD(data))
  useEffect(() => { load() }, [])
  const expire = async () => {
    if (!window.confirm('Submit all attempts whose time has expired?')) return
    const { data, error } = await supabase.rpc('admin_run_expiry'); setMsg(error ? error.message : `${data} expired attempts submitted.`); load()
  }
  if (!d) return <AppShell title="Database health"><p className="text-sm text-slate-500">{msg || 'Loading…'}</p></AppShell>
  const checks = [['Database size', d.db_size, false], ['Attempts in progress', d.in_progress, false], ['Overdue attempts', d.overdue, d.overdue > 0],
    ['Objective questions without an answer key', d.objective_without_key, d.objective_without_key > 0], ['Questions awaiting approval', d.pending_questions, false],
    ['Last audit entry', d.last_audit ? new Date(d.last_audit).toLocaleString() : 'none', false]]
  return (
    <AppShell title="Database health">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {checks.map(([l, v, bad]) => <div key={l} className={`card !p-4 ${bad ? 'ring-red-400' : ''}`}><div className="text-xs uppercase tracking-wide text-slate-500">{l}</div><div className={`mt-1 text-xl font-bold ${bad ? 'text-red-600' : 'text-navy'}`}>{v}</div></div>)}
      </div>
      <div className="mt-4 flex items-center gap-3"><button className="btn-ghost" onClick={expire} disabled={d.overdue === 0}>Submit overdue attempts now</button><button className="btn-ghost" onClick={load}>Refresh</button>{msg && <span className="text-sm text-slate-600">{msg}</span>}</div>
      <div className="card mt-4 overflow-x-auto"><h2 className="mb-2 font-semibold text-navy">Largest tables</h2>
        <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-1">Table</th><th>Approx. rows</th><th>Size</th></tr></thead>
          <tbody>{d.tables.map(t => <tr key={t.name} className="border-t"><td className="py-1">{t.name}</td><td>{t.rows}</td><td>{t.size}</td></tr>)}</tbody></table></div>
      <p className="mt-3 text-xs text-slate-500">Backups and point-in-time recovery are managed in your Supabase project settings (Database, Backups).</p>
    </AppShell>
  )
}
