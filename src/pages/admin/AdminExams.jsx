import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { ExamCard } from '../school/Exams'

export default function AdminExams() {
  const { profile } = useAuth()
  const [exams, setExams] = useState([]); const [counts, setCounts] = useState({}); const [sel, setSel] = useState(new Set())
  const [f, setF] = useState({ title: '', body: 'WAEC', duration: 60, starts_at: '', ends_at: '' }); const [msg, setMsg] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const load = useCallback(async () => {
    const [e, c] = await Promise.all([
      supabase.from('examinations').select('id, title, body, duration_minutes, starts_at, ends_at, results_released, classes(name), examination_attempts(count)')
        .is('owner_id', null).is('organisation_id', null).order('created_at', { ascending: false }),
      supabase.rpc('exam_question_counts')
    ])
    setExams(e.data || []); setCounts(Object.fromEntries((c.data || []).map(r => [r.exam_id, Number(r.qcount)]))); setSel(new Set())
  }, [])
  useEffect(() => { load() }, [load])

  const add = async (e) => {
    e.preventDefault(); setMsg(null)
    const { error } = await supabase.from('examinations').insert({ title: f.title.trim(), body: f.body, duration_minutes: Number(f.duration), kind: 'platform', created_by: profile.id,
      starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null })
    if (error) return setMsg('Could not create the examination.')
    setF({ ...f, title: '' }); load()
  }
  const bulk = async (release) => {
    if (!window.confirm(`${release ? 'Release' : 'Withhold'} results for ${sel.size} examinations?`)) return
    await supabase.from('examinations').update({ results_released: release }).in('id', [...sel]); load()
  }
  const toggle = (id) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }

  return (
    <AppShell title="Platform examinations">
      <form onSubmit={add} className="card mb-4 grid gap-3 sm:grid-cols-4">
        <input className="input sm:col-span-2" required placeholder="Examination title" value={f.title} onChange={set('title')} />
        <select className="input" value={f.body} onChange={set('body')}><option>JAMB</option><option>WAEC</option><option>NECO</option></select>
        <input className="input" type="number" min="5" max="300" value={f.duration} onChange={set('duration')} title="Duration in minutes" />
        <input className="input sm:col-span-2" type="datetime-local" value={f.starts_at} onChange={set('starts_at')} title="Opens" />
        <input className="input sm:col-span-2" type="datetime-local" value={f.ends_at} onChange={set('ends_at')} title="Closes" />
        <button className="btn-primary sm:col-span-4">Create platform examination</button>{msg && <p className="text-sm text-red-600 sm:col-span-4">{msg}</p>}
      </form>
      <p className="mb-3 text-xs text-slate-500">Platform examinations are visible to every individual student once they have questions.</p>
      {sel.size > 0 && <div className="mb-3 flex gap-2"><button className="btn-ghost" onClick={() => bulk(true)}>Release results ({sel.size})</button><button className="btn-ghost" onClick={() => bulk(false)}>Withhold results ({sel.size})</button></div>}
      <div className="card divide-y">
        {exams.length === 0 && <p className="text-sm text-slate-600">No platform examinations yet.</p>}
        {exams.map(x => (<div key={x.id} className="flex items-start gap-3"><input type="checkbox" className="mt-5 accent-royal" checked={sel.has(x.id)} onChange={() => toggle(x.id)} />
          <div className="flex-1"><ExamCard x={x} qcount={counts[x.id] || 0} onChange={load} /></div></div>))}
      </div>
    </AppShell>
  )
}
