import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import { adminAction } from '../../lib/api'

const ROLES = ['student', 'teacher', 'school_admin', 'super_admin']
const PAGE = 25

export default function Users() {
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState({ total: 0, rows: [] })
  const [sel, setSel] = useState(new Set())
  const [bulk, setBulk] = useState('student')
  const [msg, setMsg] = useState(null)
  const [secret, setSecret] = useState(null)

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('admin_list_users', { p_search: q, p_role: role, p_limit: PAGE, p_offset: page * PAGE })
    if (error) return setMsg(error.message)
    setData(d); setSel(new Set())
  }, [q, role, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const run = async (fn) => { setMsg(null); try { await fn(); load() } catch (e) { setMsg(e.message) } }
  const setRoleFor = (u, r) => run(async () => { if (!window.confirm(`Change ${u.full_name} to ${r}?`)) return; const { error } = await supabase.rpc('admin_set_role', { p_user: u.id, p_role: r }); if (error) throw error })
  const reset = (u) => run(async () => { if (!window.confirm(`Reset the password for ${u.full_name}?`)) return; const r = await adminAction('reset_password', u.id); setSecret({ name: u.full_name, login: u.username || u.email, password: r.password }) })
  const del = (u) => run(async () => { if (window.prompt(`This permanently deletes ${u.full_name} and their data. Type DELETE to confirm.`) !== 'DELETE') return; await adminAction('delete_user', u.id) })
  const bulkRole = () => run(async () => { if (!window.confirm(`Change ${sel.size} users to ${bulk}?`)) return; const { data: n, error } = await supabase.rpc('admin_bulk_set_role', { p_users: [...sel], p_role: bulk }); if (error) throw error; setMsg(`${n} users updated.`) })
  const toggle = (id) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }

  return (
    <AppShell title="Users">
      <div className="card mb-4 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Search name, email or username" value={q} onChange={e => { setPage(0); setQ(e.target.value) }} />
        <select className="input w-44" value={role} onChange={e => { setPage(0); setRole(e.target.value) }}><option value="">All roles</option>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
        {sel.size > 0 && <>
          <span className="text-sm text-slate-600">{sel.size} selected</span>
          <select className="input w-40" value={bulk} onChange={e => setBulk(e.target.value)}>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
          <button className="btn-ghost" onClick={bulkRole}>Set role for selected</button></>}
      </div>
      {msg && <p className="mb-3 text-sm text-red-600">{msg}</p>}
      {secret && <div className="card mb-4 border border-amber-300 text-sm"><b>New temporary password for {secret.name}</b>: <code>{secret.login} / {secret.password}</code>
        <p className="text-xs text-amber-700">Shown once. Share it securely and ask them to change it.</p><button className="mt-1 text-royal hover:underline" onClick={() => setSecret(null)}>Hide</button></div>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2"></th><th>Name</th><th>Login</th><th>School</th><th>Role</th><th>Joined</th><th></th></tr></thead>
          <tbody>{data.rows.map(u => (
            <tr key={u.id} className="border-t">
              <td className="py-2"><input type="checkbox" className="accent-royal" checked={sel.has(u.id)} onChange={() => toggle(u.id)} /></td>
              <td>{u.full_name}</td><td className="text-xs">{u.username || u.email}</td><td className="text-xs">{u.org || '—'}</td>
              <td><select className="rounded border px-1 py-0.5 text-xs" value={u.role} onChange={e => setRoleFor(u, e.target.value)}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></td>
              <td className="text-xs">{new Date(u.created_at).toLocaleDateString()}</td>
              <td className="space-x-3 whitespace-nowrap text-xs"><button className="text-royal hover:underline" onClick={() => reset(u)}>Reset password</button><button className="text-red-600 hover:underline" onClick={() => del(u)}>Delete</button></td>
            </tr>))}</tbody>
        </table>
        {data.rows.length === 0 && <p className="py-3 text-sm text-slate-600">No users found.</p>}
      </div>
      {data.total > PAGE && (
        <div className="mt-3 flex items-center gap-2">
          <button className="btn-ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
          <button className="btn-ghost" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(p => p + 1)}>Next</button>
          <span className="text-xs text-slate-500">Page {page + 1} of {Math.ceil(data.total / PAGE)} · {data.total} users</span>
        </div>)}
    </AppShell>
  )
}
