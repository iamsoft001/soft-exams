import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import RichText, { QuestionImage } from '../../components/RichText'

const TYPES = ['objective', 'theory', 'essay', 'practical', 'structured']
const blank = (role) => ({
  body: 'WAEC', subject_id: '', topic_id: '', subtopic_id: '', year: '', qtype: 'objective', text: '',
  options: ['', '', '', ''], correct: 'A', explanation: '', difficulty: '', marks: 1,
  source_kind: role === 'super_admin' ? 'original_practice' : 'admin_created', source_info: '', status: 'verified', image_path: ''
})

export default function QuestionForm({ editId, onDone }) {
  const { profile } = useAuth()
  const isSuper = profile.role === 'super_admin'
  const [f, setF] = useState(blank(profile.role))
  const [subjects, setSubjects] = useState([])
  const [topics, setTopics] = useState([])
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => {
    if (!editId) return
    supabase.rpc('get_question_for_edit', { p_id: editId }).then(({ data, error }) => {
      if (error) return setMsg({ t: 'err', m: error.message })
      const q = data.question
      setF({ body: q.body, subject_id: q.subject_id, topic_id: q.topic_id || '', subtopic_id: q.subtopic_id || '', year: q.exam_year || '',
        qtype: q.qtype, text: q.body_text, options: data.options.length ? data.options : ['', '', '', ''], correct: data.correct || 'A',
        explanation: q.explanation || '', difficulty: q.difficulty || '', marks: q.marks, source_kind: q.source_kind,
        source_info: q.source_info || '', status: q.status, image_path: q.image_path || '' })
    })
  }, [editId])
  useEffect(() => {
    supabase.from('subjects').select('id, name').eq('body', f.body).eq('active', true).order('name').then(({ data }) => setSubjects(data || []))
  }, [f.body])
  useEffect(() => {
    if (!f.subject_id) return setTopics([])
    supabase.from('syllabus_topics').select('id, title, parent_id').eq('subject_id', f.subject_id).order('title').then(({ data }) => setTopics(data || []))
  }, [f.subject_id])

  const upload = async (e) => {
    const file = e.target.files[0]; if (!file) return
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return setMsg({ t: 'err', m: 'Choose an image under 2 MB.' })
    const path = `${profile.id}/${crypto.randomUUID()}.${file.name.split('.').pop().toLowerCase()}`
    const { error } = await supabase.storage.from('question-images').upload(path, file)
    error ? setMsg({ t: 'err', m: 'Image upload failed.' }) : setF({ ...f, image_path: path })
  }
  const setOpt = (i, v) => setF({ ...f, options: f.options.map((o, j) => (j === i ? v : o)) })

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    const payload = { ...f, options: f.qtype === 'objective' ? f.options.map(o => o.trim()) : [] }
    const { error } = await supabase.rpc('save_question', { p: payload, p_id: editId || null })
    setBusy(false)
    if (error) return setMsg({ t: 'err', m: error.code === '23505' ? 'This question already exists for that subject and year.' : error.message })
    onDone()
  }

  const top = topics.filter(t => !t.parent_id), subs = topics.filter(t => t.parent_id === f.topic_id)
  return (
    <form onSubmit={save} className="card space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Examination body</label>
          <select className="input" value={f.body} onChange={e => setF({ ...f, body: e.target.value, subject_id: '', topic_id: '', subtopic_id: '' })} disabled={!!editId}>
            <option>JAMB</option><option>WAEC</option><option>NECO</option></select></div>
        <div><label className="label">Subject</label>
          <select className="input" required value={f.subject_id} onChange={e => setF({ ...f, subject_id: e.target.value, topic_id: '', subtopic_id: '' })}>
            <option value="">Select</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="label">Year (past questions)</label><input className="input" type="number" min="1970" max="2100" value={f.year} onChange={set('year')} /></div>
        <div><label className="label">Topic</label>
          <select className="input" value={f.topic_id} onChange={e => setF({ ...f, topic_id: e.target.value, subtopic_id: '' })}>
            <option value="">None</option>{top.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div><label className="label">Subtopic</label>
          <select className="input" value={f.subtopic_id} onChange={set('subtopic_id')} disabled={!f.topic_id}>
            <option value="">None</option>{subs.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div><label className="label">Question type</label>
          <select className="input" value={f.qtype} onChange={set('qtype')}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
      </div>

      <div><label className="label">Question text <span className="font-normal text-slate-500">(maths: $x^2+1$ for inline, $$...$$ for display)</span></label>
        <textarea className="input h-28" required value={f.text} onChange={set('text')} />
        {f.text && <div className="mt-2 rounded bg-slate-50 p-2 text-sm"><RichText text={f.text} /></div>}</div>

      <div><label className="label">Diagram or image (optional)</label>
        <input type="file" accept="image/*" onChange={upload} className="text-xs" />
        {f.image_path && <div className="mt-2"><QuestionImage path={f.image_path} /></div>}</div>

      {f.qtype === 'objective' && (
        <div className="space-y-2">
          <div className="label">Options (select the correct one)</div>
          {f.options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correct" className="accent-royal" checked={f.correct === String.fromCharCode(65 + i)} onChange={() => setF({ ...f, correct: String.fromCharCode(65 + i) })} />
              <span className="w-5 text-sm font-semibold">{String.fromCharCode(65 + i)}</span>
              <input className="input" value={o} onChange={e => setOpt(i, e.target.value)} />
            </div>
          ))}
          {f.options.length < 6 && <button type="button" className="text-sm text-royal hover:underline" onClick={() => setF({ ...f, options: [...f.options, ''] })}>Add option</button>}
        </div>
      )}

      <div><label className="label">Explanation</label><textarea className="input h-20" value={f.explanation} onChange={set('explanation')} /></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label">Difficulty (1-5)</label><input className="input" type="number" min="1" max="5" value={f.difficulty} onChange={set('difficulty')} /></div>
        <div><label className="label">Marks</label><input className="input" type="number" step="0.5" min="0.5" value={f.marks} onChange={set('marks')} /></div>
        <div><label className="label">Source kind</label>
          <select className="input" value={f.source_kind} onChange={set('source_kind')}>
            {isSuper && <option value="verified_past">Verified past question</option>}
            <option value="original_practice">Original practice question</option>
            <option value="admin_created">Administrator-created</option></select></div>
        {isSuper && <div><label className="label">Status</label>
          <select className="input" value={f.status} onChange={set('status')}><option value="draft">draft</option><option value="pending">pending</option><option value="verified">verified</option><option value="rejected">rejected</option></select></div>}
      </div>
      <div><label className="label">Source information {f.source_kind === 'verified_past' && '(required)'}</label>
        <input className="input" value={f.source_info} onChange={set('source_info')} placeholder="e.g. exam paper, year, where it was verified" /></div>
      {msg && <p className={`text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.m}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save question'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
