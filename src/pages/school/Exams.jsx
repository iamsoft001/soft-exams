import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'

export function ExamCard({ x, qcount, onChange }) {
  const [subjects, setSubjects] = useState([])
  const [subj, setSubj] = useState('')
  const [count, setCount] = useState(20)
  const [people, setPeople] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { supabase.from('subjects').select('id, name').eq('body', x.body).eq('active', true).order('name').then(({ data }) => setSubjects(data || [])) }, [x.body])

  const add = async () => {
    setMsg(null)
    const { data, error } = await supabase.rpc('assemble_exam', { p_exam: x.id, p_subject: subj, p_count: Number(count) })
    if (error) return setMsg(error.message)
    setMsg(data === 0 ? 'No more approved questions available for that subject.' : `${data} questions added.`); onChange()
  }
  const clear = async () => {
    if (!window.confirm('Remove all questions from this examination?')) return
    const { error } = await supabase.rpc('clear_exam_questions', { p_exam: x.id }); error ? setMsg(error.message) : onChange()
  }
  const part = async () => {
    if (people) return setPeople(null)
    const { data } = await supabase.rpc('exam_participation', { p_exam: x.id }); setPeople(data || [])
  }
  const toggleRelease = async () => { await supabase.from('examinations').update({ results_released: !x.results_released }).eq('id', x.id); onChange() }

  return (
    <div className="py-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-medium text-navy">{x.body}: {x.title}</div>
          <div className="text-xs text-slate-500">{x.classes?.name || 'All classes'} · {x.duration_minutes} min · {qcount} questions · {x.examination_attempts?.[0]?.count ?? 0} attempts
            · {x.starts_at ? new Date(x.starts_at).toLocaleString() : 'No start set'}</div>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={part}>Participation</button>
          <button className="btn-ghost" onClick={toggleRelease}>{x.results_released ? 'Withhold results' : 'Release results'}</button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select className="input w-48" value={subj} onChange={e => setSubj(e.target.value)}><option value="">Add from subject…</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <input className="input w-24" type="number" min="1" max="200" value={count} onChange={e => setCount(e.target.value)} />
        <button className="btn-primary" disabled={!subj} onClick={add}>Add random questions</button>
        {qcount > 0 && <button className="text-sm text-red-600 hover:underline" onClick={clear}>Clear questions</button>}
      </div>
      {msg && <p className="mt-2 text-xs text-slate-600">{msg}</p>}
      {people && (
        <div className="mt-3 overflow-x-auto rounded bg-slate-50 p-3">
          {people.length === 0 ? <p className="text-sm text-slate-600">No one has started yet.</p> :
            <table className="w-full min-w-[480px] text-left text-xs"><thead className="uppercase text-slate-500"><tr><th>Student</th><th>Status</th><th>Score</th><th>Integrity flags</th></tr></thead>
              <tbody>{people.map((p, i) => <tr key={i} className="border-t"><td className="py-1">{p.name}</td><td>{p.status}</td><td>{p.score != null ? `${p.score}/${p.max}` : '—'}</td><td className={p.flags > 3 ? 'font-semibold text-red-600' : ''}>{p.flags}</td></tr>)}</tbody></table>}
        </div>
      )}
    </div>
  )
}

export default function Exams() {
  const { profile } = useAuth()
  const [exams, setExams] = useState([])
  const [counts, setCounts] = useState({})
  const [classes, setClasses] = useState([])
  const [f, setF] = useState({ title: '', body: 'WAEC', class_id: '', duration: 60, starts_at: '', ends_at: '' })
  const [msg, setMsg] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const load = useCallback(async () => {
    const [e, c] = await Promise.all([
      supabase.from('examinations').select('id, title, body, duration_minutes, starts_at, ends_at, results_released, classes(name), examination_attempts(count)')
        .eq('organisation_id', profile.organisation_id).order('created_at', { ascending: false }),
      supabase.rpc('exam_question_counts')
    ])
    setExams(e.data || []); setCounts(Object.fromEntries((c.data || []).map(r => [r.exam_id, Number(r.qcount)])))
  }, [profile.organisation_id])
  useEffect(() => { load(); supabase.from('classes').select('id, name').order('name').then(({ data }) => setClasses(data || [])) }, [load])

  const add = async (e) => {
    e.preventDefault(); setMsg(null)
    const { error } = await supabase.from('examinations').insert({
      title: f.title.trim(), body: f.body, organisation_id: profile.organisation_id, created_by: profile.id, kind: 'school',
      class_id: f.class_id || null, duration_minutes: Number(f.duration),
      starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null
    })
    if (error) return setMsg('Could not create the examination.')
    setF({ ...f, title: '' }); load()
  }

  return (
    <AppShell title="School examinations">
      <form onSubmit={add} className="card mb-4 grid gap-3 sm:grid-cols-2">
        <input className="input sm:col-span-2" required placeholder="Examination title" value={f.title} onChange={set('title')} />
        <select className="input" value={f.body} onChange={set('body')}><option>JAMB</option><option>WAEC</option><option>NECO</option></select>
        <select className="input" value={f.class_id} onChange={set('class_id')}><option value="">All classes</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <div><label className="label">Duration (minutes)</label><input className="input" type="number" min="5" max="300" value={f.duration} onChange={set('duration')} /></div>
        <div />
        <div><label className="label">Opens</label><input className="input" type="datetime-local" value={f.starts_at} onChange={set('starts_at')} /></div>
        <div><label className="label">Closes</label><input className="input" type="datetime-local" value={f.ends_at} onChange={set('ends_at')} /></div>
        <button className="btn-primary sm:col-span-2">Create examination</button>
        {msg && <p className="text-sm text-red-600 sm:col-span-2">{msg}</p>}
      </form>
      <div className="card divide-y">
        {exams.length === 0 && <p className="text-sm text-slate-600">No examinations yet.</p>}
        {exams.map(x => <ExamCard key={x.id} x={x} qcount={counts[x.id] || 0} onChange={load} />)}
      </div>
    </AppShell>
  )
}
