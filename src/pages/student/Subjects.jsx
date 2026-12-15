import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const BODIES = ['JAMB', 'WAEC', 'NECO']

export default function Subjects() {
  const [body, setBody] = useState('WAEC')
  const [subjects, setSubjects] = useState([])
  const [chosen, setChosen] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    (async () => {
      setLoading(true); setMsg(null)
      const [subs, sel] = await Promise.all([
        supabase.from('subjects').select('id, name').eq('body', body).order('name'),
        supabase.from('student_subject_selections').select('subject_id, subjects!inner(body)').eq('subjects.body', body)
      ])
      setSubjects(subs.data || [])
      setChosen(new Set((sel.data || []).map(x => x.subject_id)))
      setLoading(false)
    })()
  }, [body])

  const toggle = (id) => {
    const n = new Set(chosen); n.has(id) ? n.delete(id) : n.add(id); setChosen(n)
  }
  const save = async () => {
    setMsg(null)
    const { error } = await supabase.rpc('set_my_subjects', { p_body: body, p_subjects: [...chosen] })
    setMsg(error ? { t: 'err', m: 'Could not save. Try again.' } : { t: 'ok', m: 'Subjects saved.' })
  }

  return (
    <AppShell title="My subjects">
      <div className="mb-4 flex gap-2">
        {BODIES.map(b => (
          <button key={b} onClick={() => setBody(b)}
            className={body === b ? 'btn-primary' : 'btn-ghost'}>{b}</button>
        ))}
      </div>
      <div className="card">
        {body === 'JAMB' && (
          <p className="mb-3 rounded bg-slate-50 p-3 text-sm text-slate-600">
            JAMB subjects are chosen by course so your combination can be checked. Use the JAMB course page instead.
          </p>
        )}
        {body === 'JAMB' ? <Link to="/dashboard/jamb" className="btn-primary">Go to JAMB course selection</Link>
          : loading ? <p className="text-sm text-slate-500">Loading…</p>
          : subjects.length === 0
            ? <p className="text-sm text-slate-600">No {body} subjects have been published yet.</p>
            : <>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {subjects.map(s => (
                    <li key={s.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                        <input type="checkbox" className="h-4 w-4 accent-royal" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} />
                        <span className="text-sm">{s.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center gap-3">
                  <button onClick={save} className="btn-primary">Save subjects</button>
                  {msg && <span className={`text-sm ${msg.t === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.m}</span>}
                </div>
              </>}
      </div>
    </AppShell>
  )
}
