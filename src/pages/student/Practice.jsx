import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function Practice() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const preset = useRef({ subject: params.get('subject'), topic: params.get('topic') })
  const [body, setBody] = useState(params.get('body') || 'WAEC')
  const [subjects, setSubjects] = useState([])
  const [pick, setPick] = useState(new Set())
  const [topics, setTopics] = useState([])
  const [topic, setTopic] = useState('')
  const [year, setYear] = useState('')
  const [count, setCount] = useState(20)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    setTopic('')
    supabase.from('subjects').select('id, name').eq('body', body).eq('active', true).order('name').then(({ data }) => {
      setSubjects(data || [])
      const s = preset.current.subject
      setPick(s && (data || []).some(x => x.id === s) ? new Set([s]) : new Set())
    })
  }, [body])
  useEffect(() => {
    setTopic(''); setTopics([])
    if (pick.size !== 1) return
    supabase.from('syllabus_topics').select('id, title').eq('subject_id', [...pick][0]).is('parent_id', null).order('title').then(({ data }) => {
      setTopics(data || [])
      if (preset.current.topic && (data || []).some(t => t.id === preset.current.topic)) setTopic(preset.current.topic)
      preset.current = { subject: null, topic: null }
    })
  }, [pick])

  const toggle = (id) => { const n = new Set(pick); n.has(id) ? n.delete(id) : n.add(id); setPick(n) }
  const go = async (fn, args) => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc(fn, args)
    setBusy(false)
    if (error) return setMsg(error.message)
    nav(`/exam/${data}/start`)
  }
  const create = (mode) => go('create_practice', { p_body: body, p_subjects: [...pick], p_count: Number(count), p_topic: topic || null, p_year: year ? Number(year) : null, p_mode: mode })

  return (
    <AppShell title="Practice and mock exams">
      <div className="card space-y-4">
        <div className="flex gap-2">{['JAMB', 'WAEC', 'NECO'].map(b => <button key={b} className={body === b ? 'btn-primary' : 'btn-ghost'} onClick={() => { preset.current = { subject: null, topic: null }; setBody(b) }}>{b}</button>)}</div>
        {body === 'JAMB' && (
          <div className="rounded bg-slate-50 p-3 text-sm">
            <p className="text-slate-600">Full simulation uses your saved JAMB course combination and the configured exam structure. Scores are simulated.</p>
            <button className="btn-gold mt-2" disabled={busy} onClick={() => go('create_jamb_mock', {})}>Start JAMB simulation</button>
          </div>
        )}
        <div>
          <div className="label">Subjects</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {subjects.map(s => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm hover:bg-slate-50">
                <input type="checkbox" className="accent-royal" checked={pick.has(s.id)} onChange={() => toggle(s.id)} />{s.name}</label>
            ))}
            {subjects.length === 0 && <p className="text-sm text-slate-600">No {body} subjects are published yet.</p>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Topic (one subject only)</label>
            <select className="input" value={topic} onChange={e => setTopic(e.target.value)} disabled={pick.size !== 1}>
              <option value="">All topics</option>{topics.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
          <div><label className="label">Past-question year</label><input className="input cursor-not-allowed bg-slate-100 text-slate-500" type="text" value="Coming soon" disabled readOnly aria-describedby="past-year-note" /><p id="past-year-note" className="mt-1 text-xs text-slate-500">Past-question years will be available when the question sets are ready.</p></div>
          <div><label className="label">Number of questions</label><select className="input" value={count} onChange={e => setCount(Number(e.target.value))}><option value={20}>20 questions</option><option value={30}>30 questions</option><option value={50}>50 questions</option><option value={60}>60 questions</option><option value={80}>80 questions</option><option value={100}>100 questions</option></select></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy || pick.size === 0} onClick={() => create('practice')}>Start practice</button>
          <button className="btn-gold" disabled={busy || pick.size === 0} onClick={() => create('mock')}>Start mock exam (stricter timing)</button>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <p className="text-xs text-slate-500">Questions come from the approved question bank. Only objective questions are used here, because they can be marked automatically.</p>
      </div>
    </AppShell>
  )
}
