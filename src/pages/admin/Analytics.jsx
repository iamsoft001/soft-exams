import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import { LineChart, BarRow } from '../../components/Charts'

export default function Analytics() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => { supabase.rpc('platform_analytics').then(({ data, error }) => error ? setErr('Could not load analytics.') : setD(data)) }, [])
  if (err) return <AppShell title="Platform analytics"><p className="text-red-600">{err}</p></AppShell>
  if (!d) return <AppShell title="Platform analytics"><p className="text-sm text-slate-500">Loading…</p></AppShell>
  const roles = [['Students', d.users.student], ['Teachers', d.users.teacher], ['School admins', d.users.school_admin], ['Super admins', d.users.super_admin], ['Schools', d.schools]]
  const maxQ = Math.max(1, ...d.questions.map(q => q.n))
  const maxT = Math.max(1, ...d.top_subjects.map(t => t.n))
  return (
    <AppShell title="Platform analytics">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {roles.map(([l, v]) => <div key={l} className="card !p-4"><div className="text-xs uppercase tracking-wide text-slate-500">{l}</div><div className="mt-1 text-2xl font-bold text-navy">{v ?? 0}</div></div>)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card"><h2 className="font-semibold text-navy">Exam attempts, last 30 days</h2>
          {d.attempts_per_day.length === 0 ? <p className="mt-2 text-sm text-slate-600">No attempts yet.</p>
            : <LineChart points={d.attempts_per_day.map(p => ({ label: p.day, value: p.n }))} max={Math.max(5, ...d.attempts_per_day.map(p => p.n))} />}</section>
        <section className="card"><h2 className="font-semibold text-navy">Average simulated score by exam body</h2>
          {d.avg_by_body.length === 0 ? <p className="mt-2 text-sm text-slate-600">No results yet.</p> : d.avg_by_body.map(b => <BarRow key={b.body} label={`${b.body} (${b.attempts} attempts)`} value={b.avg} />)}</section>
        <section className="card"><h2 className="font-semibold text-navy">Question bank</h2>
          {d.questions.length === 0 ? <p className="mt-2 text-sm text-slate-600">No questions yet.</p> : d.questions.map((q, i) => <BarRow key={i} label={`${q.body} · ${q.kind.replace('_', ' ')} · ${q.status}`} value={q.n} max={maxQ} suffix="" />)}</section>
        <section className="card"><h2 className="font-semibold text-navy">Most practised subjects, last 30 days</h2>
          {d.top_subjects.length === 0 ? <p className="mt-2 text-sm text-slate-600">No activity yet.</p> : d.top_subjects.map((t, i) => <BarRow key={i} label={`${t.body}: ${t.subject}`} value={t.n} max={maxT} suffix=" questions" />)}</section>
      </div>
    </AppShell>
  )
}
