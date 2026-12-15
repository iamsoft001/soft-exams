import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const PAGE = 20
export default function Schools() {
  const [q, setQ] = useState(''); const [page, setPage] = useState(0)
  const [data, setData] = useState({ total: 0, rows: [] }); const [msg, setMsg] = useState(null)
  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('admin_list_orgs', { p_search: q, p_limit: PAGE, p_offset: page * PAGE })
    error ? setMsg(error.message) : setData(d)
  }, [q, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  const toggle = async (o) => {
    if (!window.confirm(o.suspended ? `Reinstate ${o.name}?` : `Suspend ${o.name}? Its staff and students will lose access to school data until reinstated.`)) return
    const { error } = await supabase.rpc('admin_set_org_suspended', { p_org: o.id, p_flag: !o.suspended })
    error ? setMsg(error.message) : load()
  }
  return (
    <AppShell title="Schools">
      <div className="card mb-4"><input className="input max-w-xs" placeholder="Search schools" value={q} onChange={e => { setPage(0); setQ(e.target.value) }} /></div>
      {msg && <p className="mb-3 text-sm text-red-600">{msg}</p>}
      <div className="card divide-y">
        {data.rows.length === 0 && <p className="text-sm text-slate-600">No schools found.</p>}
        {data.rows.map(o => (
          <div key={o.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div><div className="font-medium text-navy">{o.name} {o.suspended && <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs text-red-700">suspended</span>}</div>
              <div className="text-xs text-slate-500">{[o.address, o.phone].filter(Boolean).join(' · ')} · {o.students} students · {o.teachers} teachers · {o.classes} classes · {o.exams} exams · since {new Date(o.created_at).toLocaleDateString()}</div></div>
            <button className={o.suspended ? 'btn-primary' : 'btn-ghost'} onClick={() => toggle(o)}>{o.suspended ? 'Reinstate' : 'Suspend'}</button>
          </div>))}
      </div>
      {data.total > PAGE && <div className="mt-3 flex items-center gap-2"><button className="btn-ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button className="btn-ghost" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(p => p + 1)}>Next</button><span className="text-xs text-slate-500">{data.total} schools</span></div>}
    </AppShell>
  )
}
