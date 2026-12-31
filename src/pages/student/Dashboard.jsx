import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { LineChart } from '../../components/Charts'


function displayExamTitle(exam) {
  const title = exam.title || ''
  const generated = /^(Practice|Mock)\\s+/.test(title)
  if (!generated || !exam.created_at) return title

  const baseTitle = title.replace(/\\s+\\d{2}\\s+[A-Za-z]{3}\\s+\\d{2}:\\d{2}$/, '')
  const date = new Date(exam.created_at)
  if (Number.isNaN(date.getTime())) return title

  const localDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', day: '2-digit', month: 'short'
  }).format(date)
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(date)

  return `${baseTitle} ${localDate} ${localTime}`
}

const Stat = ({ label, value }) => (
  <div className="card !p-4">
    <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
    <div className="mt-1 text-2xl font-bold text-navy">{value}</div>
  </div>
)

export default function Dashboard() {
  const { profile } = useAuth()
  const [stats, setStats] = useState(null)
  const [selected, setSelected] = useState([])
  const [error, setError] = useState(null)
  const [exams, setExams] = useState([])
  const [trend, setTrend] = useState([])
  const [weak, setWeak] = useState([])

  useEffect(() => {
    (async () => {
      await supabase.rpc('close_my_expired')
      supabase.rpc('my_exams').then(({ data }) => setExams(data || []))
      supabase.rpc('student_trend').then(({ data }) => setTrend(data || []))
      supabase.rpc('student_weak_topics').then(({ data }) => setWeak(data || []))
      const [s, sel] = await Promise.all([
        supabase.rpc('student_stats'),
        supabase.from('student_subject_selections').select('subjects(name, body)')
      ])
      if (s.error) return setError('Could not load your statistics.')
      setStats(s.data)
      setSelected((sel.data || []).map(x => x.subjects).filter(Boolean))
    })()
  }, [])

  const pct = (v) => (v == null ? '—' : `${v}%`)
  const first = profile?.full_name?.split(' ')[0]

  return (
    <AppShell title={`Welcome, ${first || 'student'}`}>
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Exams taken" value={stats?.attempts ?? '…'} />
        <Stat label="Average" value={stats ? pct(stats.average) : '…'} />
        <Stat label="Best score" value={stats ? pct(stats.best) : '…'} />
      </div>
      <p className="mt-2 text-xs text-slate-500">Practice scores are simulated, not official results.</p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold text-navy">My subjects</h2>
          {selected.length === 0
            ? <p className="mt-2 text-sm text-slate-600">You have not chosen any subjects yet.</p>
            : <ul className="mt-3 flex flex-wrap gap-2">
                {selected.map((s, i) => (
                  <li key={i} className="rounded-full bg-royal/10 px-3 py-1 text-sm text-royal">{s.body}: {s.name}</li>
                ))}
              </ul>}
          <Link to="/dashboard/subjects" className="btn-primary mt-4">Choose subjects</Link>
        </section>

        <section className="card">
          <h2 className="font-semibold text-navy">Subject performance</h2>
          {!stats || stats.subjects.length === 0
            ? <p className="mt-2 text-sm text-slate-600">Complete an examination to see your performance by subject.</p>
            : <div className="mt-3 space-y-3">
                {stats.subjects.map(s => (
                  <div key={s.name}>
                    <div className="flex justify-between text-sm"><span>{s.name}</span><span className="font-medium">{s.pct}%</span></div>
                    <div className="mt-1 h-2 rounded bg-slate-100">
                      <div className={`h-2 rounded ${s.pct < 50 ? 'bg-gold' : 'bg-royal'}`} style={{ width: `${s.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>}
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold text-navy">Score history</h2>
          {trend.length === 0 ? <p className="mt-2 text-sm text-slate-600">Your scores over time will appear here after your first examination.</p>
            : <LineChart points={trend.map(t => ({ label: `${t.title} (${new Date(t.at).toLocaleDateString()})`, value: Number(t.pct) || 0 }))} />}
        </section>
        <section className="card">
          <h2 className="font-semibold text-navy">Topics to work on</h2>
          {weak.length === 0 ? <p className="mt-2 text-sm text-slate-600">Once you have answered at least 3 questions in a topic, your weakest topics are shown here with a practice link.</p>
            : <ul className="mt-2 divide-y text-sm">{weak.map(w => (
                <li key={w.topic_id} className="flex items-center justify-between gap-2 py-2">
                  <span>{w.title} <span className="text-xs text-slate-500">({w.body} {w.subject} · {w.accuracy}% of {w.answered})</span></span>
                  <Link className="text-royal hover:underline" to={`/dashboard/practice?body=${w.body}&subject=${w.subject_id}&topic=${w.topic_id}`}>Practise</Link>
                </li>))}</ul>}
        </section>
      </div>
      <section className="card mt-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-navy">Your examinations</h2>
          <Link to="/dashboard/practice" className="btn-primary !py-1.5">Practice or mock exam</Link>
        </div>
        {exams.length === 0 ? <p className="mt-2 text-sm text-slate-600">No examinations have been assigned to you yet.</p> : (
          <ul className="mt-3 divide-y">
            {exams.map(x => (
              <li key={x.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div><div className="text-sm font-medium">{x.body}: {displayExamTitle(x)}</div>
                  <div className="text-xs text-slate-500">{x.qcount} questions · {x.duration_minutes} min{x.starts_at ? ` · opens ${new Date(x.starts_at).toLocaleString()}` : ''}</div></div>
                {['submitted', 'marked'].includes(x.attempt_status)
                  ? <Link to={`/exam/result/${x.attempt_id}`} className="btn-ghost">View result</Link>
                  : <Link to={`/exam/${x.id}/start`} className="btn-gold">{x.attempt_status === 'in_progress' ? 'Resume' : 'Start'}</Link>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  )
}
