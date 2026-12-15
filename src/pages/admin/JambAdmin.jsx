import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import { parseCsv } from '../../lib/api'

const SAMPLE = 'discipline,course,subject,group\nEngineering and Technology,Example Course,Mathematics,0\nEngineering and Technology,Example Course,Physics,1\nEngineering and Technology,Example Course,Chemistry,1'

export default function JambAdmin() {
  const [disciplines, setDisciplines] = useState([])
  const [subjects, setSubjects] = useState([])
  const [courses, setCourses] = useState([])
  const [course, setCourse] = useState('')
  const [combos, setCombos] = useState([])
  const [newSubject, setNewSubject] = useState('')
  const [newCourse, setNewCourse] = useState({ discipline: '', name: '' })
  const [row, setRow] = useState({ subject: '', group: 0 })
  const [meta, setMeta] = useState({ source: '', version: '', date: '' })
  const [csv, setCsv] = useState('')
  const [preview, setPreview] = useState(null)
  const [msg, setMsg] = useState(null)

  const loadBase = useCallback(async () => {
    const [d, s, c] = await Promise.all([
      supabase.from('disciplines').select('id, name').order('name'),
      supabase.from('subjects').select('id, name').eq('body', 'JAMB').order('name'),
      supabase.from('courses').select('id, name, discipline_id').order('name').limit(2000)
    ])
    setDisciplines(d.data || []); setSubjects(s.data || []); setCourses(c.data || [])
  }, [])
  const loadCombos = useCallback(async () => {
    if (!course) return setCombos([])
    const { data } = await supabase.from('course_subject_combinations')
      .select('id, group_no, approval_status, source, version, date_verified, subjects(name)').eq('course_id', course).order('group_no')
    setCombos(data || [])
  }, [course])
  useEffect(() => { loadBase() }, [loadBase])
  useEffect(() => { loadCombos() }, [loadCombos])

  const ok = (m) => setMsg({ t: 'ok', m }); const bad = (m) => setMsg({ t: 'err', m })

  const addSubject = async () => {
    const { error } = await supabase.from('subjects').insert({ body: 'JAMB', name: newSubject.trim() })
    error ? bad('Could not add subject (it may already exist).') : (setNewSubject(''), loadBase())
  }
  const addCourse = async () => {
    const { error } = await supabase.from('courses').insert({ discipline_id: newCourse.discipline, name: newCourse.name.trim() })
    error ? bad('Could not add course (it may already exist).') : (setNewCourse({ ...newCourse, name: '' }), loadBase())
  }
  const addRow = async () => {
    const { error } = await supabase.from('course_subject_combinations').insert({ course_id: course, subject_id: row.subject, group_no: Number(row.group) })
    error ? bad('Could not add that subject to the course.') : loadCombos()
  }
  const delRow = async (id) => { await supabase.from('course_subject_combinations').delete().eq('id', id); loadCombos() }
  const setStatus = async (status) => {
    if (status === 'verified' && !meta.source.trim()) return bad('Enter the official source before publishing.')
    const patch = status === 'verified'
      ? { approval_status: status, source: meta.source.trim(), version: meta.version.trim() || null, date_verified: meta.date || null }
      : { approval_status: status }
    const { error } = await supabase.from('course_subject_combinations').update(patch).eq('course_id', course)
    if (error) return bad('Update failed.')
    await supabase.from('audit_logs').insert({ action: `jamb_${status}`, entity: 'course', entity_id: course, detail: meta })
    ok(status === 'verified' ? 'Published. Students can now see this course.' : 'Moved back to pending.'); loadCombos()
  }

  const runPreview = () => {
    const rows = parseCsv(csv); const errors = []; const good = []
    rows.forEach((r, i) => {
      const d = disciplines.find(x => x.name.toLowerCase() === (r.discipline || '').toLowerCase())
      const s = subjects.find(x => x.name.toLowerCase() === (r.subject || '').toLowerCase())
      const g = Number(r.group)
      if (!d) errors.push(`Row ${i + 2}: unknown discipline "${r.discipline}"`)
      else if (!r.course) errors.push(`Row ${i + 2}: missing course`)
      else if (!s) errors.push(`Row ${i + 2}: unknown JAMB subject "${r.subject}" (add it first)`)
      else if (!Number.isInteger(g) || g < 0) errors.push(`Row ${i + 2}: group must be 0 or a positive whole number`)
      else good.push({ d, course: r.course, s, g })
    })
    const seen = new Set(); const dupes = good.filter(x => { const k = `${x.d.id}|${x.course.toLowerCase()}|${x.s.id}`; if (seen.has(k)) return true; seen.add(k); return false })
    dupes.forEach(x => errors.push(`Duplicate in file: ${x.course} / ${x.s.name}`))
    setPreview({ good: good.filter(x => !dupes.includes(x)), errors })
  }
  const confirmImport = async () => {
    let added = 0, skipped = 0
    for (const x of preview.good) {
      let c = courses.find(k => k.discipline_id === x.d.id && k.name.toLowerCase() === x.course.toLowerCase())
      if (!c) {
        const { data } = await supabase.from('courses').insert({ discipline_id: x.d.id, name: x.course }).select('id, name, discipline_id').single()
        c = data; if (c) courses.push(c)
      }
      if (!c) { skipped++; continue }
      const { error } = await supabase.from('course_subject_combinations').insert({ course_id: c.id, subject_id: x.s.id, group_no: x.g })
      error ? skipped++ : added++
    }
    await supabase.from('audit_logs').insert({ action: 'jamb_import', entity: 'course_subject_combinations', detail: { added, skipped } })
    setPreview(null); setCsv(''); loadBase(); loadCombos()
    ok(`Import finished: ${added} added as pending, ${skipped} skipped (already present). Review and publish each course.`)
  }

  const status = combos[0]?.approval_status

  return (
    <AppShell title="JAMB courses and combinations">
      {msg && <p className={`mb-3 text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.m}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="font-semibold text-navy">Subjects and courses</h2>
          <div className="flex gap-2"><input className="input" placeholder="New JAMB subject" value={newSubject} onChange={e => setNewSubject(e.target.value)} />
            <button className="btn-ghost" disabled={!newSubject.trim()} onClick={addSubject}>Add</button></div>
          <select className="input" value={newCourse.discipline} onChange={e => setNewCourse({ ...newCourse, discipline: e.target.value })}>
            <option value="">Discipline</option>{disciplines.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <div className="flex gap-2"><input className="input" placeholder="New course name" value={newCourse.name} onChange={e => setNewCourse({ ...newCourse, name: e.target.value })} />
            <button className="btn-ghost" disabled={!newCourse.discipline || !newCourse.name.trim()} onClick={addCourse}>Add</button></div>
        </div>

        <div className="card space-y-3">
          <h2 className="font-semibold text-navy">Bulk import (CSV)</h2>
          <p className="text-xs text-slate-500">Columns: discipline, course, subject, group. Group 0 = compulsory; group 1, 2… = the student picks one from that group. Use only data from the official JAMB IBASS list.</p>
          <textarea className="input h-24 font-mono text-xs" placeholder={SAMPLE} value={csv} onChange={e => { setCsv(e.target.value); setPreview(null) }} />
          <input type="file" accept=".csv" className="text-xs" onChange={async e => e.target.files[0] && setCsv(await e.target.files[0].text())} />
          <button className="btn-ghost" disabled={!csv.trim()} onClick={runPreview}>Preview</button>
          {preview && (
            <div className="rounded bg-slate-50 p-3 text-xs">
              <div>{preview.good.length} valid rows, {preview.errors.length} problems.</div>
              {preview.errors.slice(0, 8).map((e, i) => <div key={i} className="text-red-600">{e}</div>)}
              <button className="btn-primary mt-2" disabled={preview.good.length === 0} onClick={confirmImport}>Import {preview.good.length} valid rows as pending</button>
            </div>
          )}
        </div>
      </div>

      <div className="card mt-4 space-y-3">
        <h2 className="font-semibold text-navy">Course requirements</h2>
        <select className="input max-w-md" value={course} onChange={e => setCourse(e.target.value)}>
          <option value="">Select a course</option>{courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        {course && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              Status: <span className={`rounded-full px-2 py-0.5 text-xs ${status === 'verified' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{status || 'no requirements'}</span>
            </div>
            <ul className="divide-y text-sm">
              {combos.map(c => (
                <li key={c.id} className="flex items-center justify-between py-2">
                  <span>{c.subjects.name} <span className="text-xs text-slate-500">({c.group_no === 0 ? 'compulsory' : `choose one, group ${c.group_no}`})</span></span>
                  <button className="text-red-600 hover:underline" onClick={() => window.confirm('Remove this subject from the course?') && delRow(c.id)}>Remove</button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <select className="input w-56" value={row.subject} onChange={e => setRow({ ...row, subject: e.target.value })}>
                <option value="">Subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <input className="input w-28" type="number" min="0" value={row.group} onChange={e => setRow({ ...row, group: e.target.value })} title="0 = compulsory" />
              <button className="btn-ghost" disabled={!row.subject} onClick={addRow}>Add to course</button>
            </div>
            <div className="grid gap-2 border-t pt-3 sm:grid-cols-3">
              <input className="input" placeholder="Official source (required)" value={meta.source} onChange={e => setMeta({ ...meta, source: e.target.value })} />
              <input className="input" placeholder="Version / year" value={meta.version} onChange={e => setMeta({ ...meta, version: e.target.value })} />
              <input className="input" type="date" value={meta.date} onChange={e => setMeta({ ...meta, date: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <button className="btn-primary" disabled={combos.length === 0} onClick={() => setStatus('verified')}>Approve and publish</button>
              <button className="btn-ghost" disabled={combos.length === 0} onClick={() => setStatus('pending')}>Unpublish</button>
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
