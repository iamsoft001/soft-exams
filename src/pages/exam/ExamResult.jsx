import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import RichText, { QuestionImage } from '../../components/RichText'
import Logo from '../../components/Logo'

export default function ExamResult() {
  const { attemptId } = useParams()
  const [r, setR] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => {
    supabase.rpc('get_attempt_result', { p_attempt: attemptId }).then(({ data, error }) => error ? setErr('Could not load this result.') : setR(data))
  }, [attemptId])

  if (err) return <div className="p-10 text-center text-red-600">{err}</div>
  if (!r) return <div className="p-10 text-center text-slate-500">Loading…</div>
  const pct = r.max ? Math.round((100 * r.total) / r.max) : 0
  return (
    <div className="min-h-screen bg-mist">
      <header className="bg-navy print:hidden"><div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 text-white"><Logo light /><Link to="/dashboard" className="btn-gold !py-1.5">Dashboard</Link></div></header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <div className="card text-center">
          <h1 className="text-lg font-bold text-navy">{r.title}</h1>
          {!r.released ? <p className="mt-3 text-sm text-slate-600">Your examination was submitted. Results have not been released yet.</p> : (
            <>
              <div className="mt-3 text-5xl font-extrabold text-royal">{pct}%</div>
              <div className="text-sm text-slate-600">{r.total} out of {r.max} marks{r.simulated && ' · simulated score, not an official result'}</div>
              {r.pending && <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Some written answers are still being marked, so this score may increase.</p>}
              <div className="mt-4 grid grid-cols-4 gap-2 text-sm">
                <div className="rounded bg-green-50 p-2"><b>{r.correct}</b><div className="text-xs">correct</div></div>
                <div className="rounded bg-red-50 p-2"><b>{r.incorrect}</b><div className="text-xs">wrong</div></div>
                <div className="rounded bg-slate-100 p-2"><b>{r.unanswered}</b><div className="text-xs">skipped</div></div>
                <div className="rounded bg-slate-100 p-2"><b>{Math.floor(r.seconds / 60)}m</b><div className="text-xs">time taken</div></div>
              </div>
              <button className="btn-ghost mt-4 print:hidden" onClick={() => window.print()}>Print / save as PDF</button>
            </>
          )}
        </div>
        {r.released && r.subjects.length > 0 && (
          <div className="card"><h2 className="font-semibold text-navy">By subject</h2>
            {r.subjects.map(s => (
              <div key={s.name} className="mt-3"><div className="flex justify-between text-sm"><span>{s.name}</span><span>{s.score}/{s.max}</span></div>
                <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-royal" style={{ width: `${s.max ? (100 * s.score) / s.max : 0}%` }} /></div></div>
            ))}</div>
        )}
        {r.released && r.review?.map((q, i) => (
          <div key={i} className="card">
            <div className="text-xs text-slate-500">Question {i + 1}</div>
            <div className="mt-1 text-sm"><RichText text={q.text} /></div>
            {q.image_path && <div className="mt-2"><QuestionImage path={q.image_path} /></div>}
            {q.qtype === 'objective' ? (
              <div className="mt-3 space-y-1">
                {q.options.map(o => (
                  <div key={o.label} className={`rounded p-2 text-sm ${o.label === q.correct ? 'bg-green-50 text-green-800' : o.label === q.selected ? 'bg-red-50 text-red-800' : ''}`}>
                    <b>{o.label}.</b> <RichText text={o.text} />{o.label === q.correct && ' ✓'}{o.label === q.selected && o.label !== q.correct && ' (your answer)'}
                  </div>
                ))}
                {!q.selected && <div className="text-xs text-slate-500">You did not answer this question.</div>}
              </div>
            ) : (
              <div className="mt-3 text-sm"><div className="whitespace-pre-wrap rounded bg-slate-50 p-2">{q.text_answer || 'No answer'}</div>
                <div className="mt-1 text-xs text-slate-600">{q.awarded == null ? 'Awaiting marking' : `Marks: ${q.awarded}/${q.marks}`}{q.comment && ` · ${q.comment}`}</div></div>
            )}
            {q.explanation && <div className="mt-2 rounded bg-blue-50 p-2 text-xs text-slate-700"><b>Explanation:</b> <RichText text={q.explanation} /></div>}
          </div>
        ))}
      </main>
    </div>
  )
}
