import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const PAGE = 30
export default function AuditLogs() {
  const [q, setQ] = useState(''); const [from, setFrom] = useState(''); const [page, setPage] = useState(0)
  const [rows, setRows] = useState([]); const [total, setTotal] = useState(0); const [names, setNames] = useState({})
  const load = useCallback(async () => {
    let query = supabase.from('audit_logs').select('id, actor_id, action, entity, entity_id, detail, created_at', { count: 'exact' })
    if (q.trim()) query = query.ilike('action', `%${q.trim().replace(/[%_]/g, '')}%`)
    if (from) query = query.gte('created_at', new Date(from).toISOString())
    const { data, count } = await query.order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
    setRows(data || []); setTotal(count || 0)
    const ids = [...new Set((data || []).map(r => r.actor_id).filter(Boolean))]
    if (ids.length) { const { data: p } = await supabase.from('profiles').select('id, full_name').in('id', ids); setNames(Object.fromEntries((p || []).map(x => [x.id, x.full_name]))) }
  }, [q, from, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  return (
    <AppShell title="Audit logs">
      <div className="card mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Filter by action, e.g. submit" value={q} onChange={e => { setPage(0); setQ(e.target.value) }} />
        <input className="input w-48" type="date" value={from} onChange={e => { setPage(0); setFrom(e.target.value) }} title="From date" />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="uppercase text-slate-500"><tr><th className="py-2">When</th><th>Who</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.id} className="border-t align-top"><td className="py-1.5 whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
            <td>{names[r.actor_id] || (r.actor_id ? r.actor_id.slice(0, 8) : 'system')}</td><td className="font-medium">{r.action}</td><td>{r.entity} {r.entity_id?.slice(0, 8)}</td>
            <td className="max-w-xs truncate text-slate-500">{r.detail ? JSON.stringify(r.detail) : ''}</td></tr>)}</tbody>
        </table>
        {rows.length === 0 && <p className="py-3 text-sm text-slate-600">No log entries.</p>}
      </div>
      {total > PAGE && <div className="mt-3 flex items-center gap-2"><button className="btn-ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button className="btn-ghost" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(p => p + 1)}>Next</button><span className="text-xs text-slate-500">{total} entries</span></div>}
    </AppShell>
  )
}
