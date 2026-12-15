
import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import { downloadCsv } from '../../lib/api'
import { BarRow } from '../../components/Charts'

export default function Reports() {
  const [exams, setExams] = useState([])
  const [id, setId] = useState('')
  const [rep, setRep] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [selectedAttempt, setSelectedAttempt] = useState('')
  const [review, setReview] = useState(null)
  const [pass, setPass] = useState(50)
  const [err, setErr] = useState(null)
  const [loadingAttempts, setLoadingAttempts] = useState(false)
  const [loadingReview, setLoadingReview] = useState(false)

  useEffect(() => {
    supabase.from('examinations')
      .select('id, title, body, created_at')
      .is('owner_id', null)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data, error }) => {
        if (error) setErr('Could not load examinations.')
        else setExams(data || [])
      })
  }, [])

  useEffect(() => {
    setRep(null)
    setAttempts([])
    setSelectedAttempt('')
    setReview(null)
    setErr(null)

    if (!id) return

    let active = true
    setLoadingAttempts(true)

    Promise.all([
      supabase.rpc('exam_report', { p_exam: id }),
      supabase.rpc('staff_exam_attempts', { p_exam: id })
    ]).then(([reportResult, attemptsResult]) => {
      if (!active) return

      if (reportResult.error) {
        setErr(reportResult.error.message || 'Could not load this report.')
      } else {
        setRep(reportResult.data)
      }

      if (attemptsResult.error) {
        setErr(attemptsResult.error.message || 'Could not load student attempts.')
      } else {
        setAttempts(attemptsResult.data || [])
      }

      setLoadingAttempts(false)
    })

    return () => { active = false }
  }, [id])

  useEffect(() => {
    setReview(null)
    if (!selectedAttempt) return

    let active = true
    setLoadingReview(true)

    supabase.rpc('get_staff_attempt_review', {
      p_attempt: selectedAttempt
    }).then(({ data, error }) => {
      if (!active) return

      if (error) {
        setErr(error.message || 'Could not load answer review.')
      } else {
        setReview(data)
      }

      setLoadingReview(false)
    })

    return () => { active = false }
  }, [selectedAttempt])

  const done = (rep?.students || []).filter(s => s.score != null)
  const pcts = done.map(s => s.max ? (100 * s.score) / s.max : 0)
  const avg = pcts.length
    ? (pcts.reduce((a, b) => a + b, 0) / pcts.length).toFixed(1)
    : null

  const passRate = pcts.length
    ? Math.round((100 * pcts.filter(p => p >= pass).length) / pcts.length)
    : null

  const bins = Array.from(
    { length: 10 },
    (_, i) => pcts.filter(p =>
      i === 9 ? p >= 90 : p >= i * 10 && p < (i + 1) * 10
    ).length
  )

  const maxBin = Math.max(1, ...bins)

  const exportCsv = () => {
    if (!rep) return

    downloadCsv(`${rep.title.replace(/\W+/g, '-')}-results.csv`, [
      ['Name', 'Username', 'Status', 'Score', 'Max', 'Percent', 'Theory pending', 'Integrity flags'],
      ...rep.students.map(s => [
        s.name, s.username, s.status, s.score ?? '', s.max ?? '',
        s.score != null && s.max ? ((100 * s.score) / s.max).toFixed(1) : '',
        s.pending ? 'yes' : 'no', s.flags
      ]),
      ...rep.not_started.map(n => [n, '', 'not started', '', '', '', '', ''])
    ])
  }

  const selectedStudent = attempts.find(
    a => a.attempt_id === selectedAttempt
  )

  const formatDate = value =>
    value ? new Date(value).toLocaleString() : '—'

  return (
    <AppShell title="Results and reports">

      <div className="card mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div className="min-w-[240px] flex-1">
          <label className="label">Examination</label>
          <select
            className="input"
            value={id}
            onChange={e => setId(e.target.value)}
          >
            <option value="">Select an examination</option>
            {exams.map(x => (
              <option key={x.id} value={x.id}>
                {x.body}: {x.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label">Pass mark (%)</label>
          <input
            className="input w-24"
            type="number"
            min="1"
            max="100"
            value={pass}
            onChange={e => setPass(Number(e.target.value))}
          />
        </div>

        {rep && (
          <>
            <button className="btn-primary" onClick={exportCsv}>
              Export CSV
            </button>
            <button className="btn-ghost" onClick={() => window.print()}>
              Print / save PDF
            </button>
          </>
        )}
      </div>

      {err && (
        <div className="card mb-4 text-sm text-red-600">
          {err}
        </div>
      )}

      {rep && (
        <>
          <h2 className="mb-2 text-lg font-semibold text-navy">
            {rep.body}: {rep.title}
            {!rep.released && (
              <span className="text-xs font-normal text-amber-700">
                {' '}(results withheld from students)
              </span>
            )}
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Started', rep.students.length],
              ['Not started', rep.not_started.length],
              ['Average', avg != null ? `${avg}%` : '—'],
              ['Highest', pcts.length ? `${Math.max(...pcts).toFixed(0)}%` : '—'],
              [`Pass rate (≥${pass}%)`, passRate != null ? `${passRate}%` : '—']
            ].map(([label, value]) => (
              <div key={label} className="card !p-4">
                <div className="text-xs uppercase tracking-wide text-slate-500">
                  {label}
                </div>
                <div className="mt-1 text-2xl font-bold text-navy">
                  {value}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <section className="card">
              <h3 className="font-semibold text-navy">Score distribution</h3>
              <div className="mt-3 flex h-32 items-end gap-1">
                {bins.map((n, i) => (
                  <div
                    key={i}
                    className="flex flex-1 flex-col items-center justify-end"
                  >
                    <span className="text-[10px]">{n || ''}</span>
                    <div
                      className="w-full rounded-t bg-royal"
                      style={{
                        height: `${(100 * n) / maxBin}%`,
                        minHeight: n ? 3 : 0
                      }}
                    />
                    <span className="mt-1 text-[10px] text-slate-500">
                      {i * 10}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <h3 className="font-semibold text-navy">Average by subject</h3>
              {!rep.subjects?.length ? (
                <p className="mt-2 text-sm text-slate-600">
                  No marked results yet.
                </p>
              ) : (
                rep.subjects.map(s => (
                  <BarRow
                    key={s.name}
                    label={s.name}
                    value={s.avg}
                    warn={s.avg < pass}
                  />
                ))
              )}
            </section>
          </div>

          <section className="card mt-4 overflow-x-auto">
            <h3 className="mb-2 font-semibold text-navy">
              Students' results
            </h3>

            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Name</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>%</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {rep.students.map((s, i) => {
                  const percentage = s.score != null && s.max
                    ? (100 * s.score) / s.max
                    : null

                  return (
                    <tr key={i} className="border-t">
                      <td className="py-1.5">{s.name}</td>
                      <td>{s.status}{s.pending && ' (theory pending)'}</td>
                      <td>{s.score != null ? `${s.score}/${s.max}` : '—'}</td>
                      <td className={
                        percentage != null && percentage < pass
                          ? 'text-red-600'
                          : ''
                      }>
                        {percentage != null ? percentage.toFixed(0) : '—'}
                      </td>
                      <td className={
                        s.flags > 3 ? 'font-semibold text-red-600' : ''
                      }>
                        {s.flags}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            {rep.not_started.length > 0 && (
              <p className="mt-3 text-xs text-slate-600">
                <b>Not started:</b> {rep.not_started.join(', ')}
              </p>
            )}
          </section>

          <section className="card mt-4 print:hidden">
            <h3 className="font-semibold text-navy">
              Individual student answer review
            </h3>
            <p className="mb-3 mt-1 text-sm text-slate-500">
              Select a student to inspect their submitted answers, correct answers
              and marking details. This staff review is available even when
              results are withheld from students.
            </p>

            <label className="label">Select student</label>
            <select
              className="input w-full"
              value={selectedAttempt}
              onChange={e => setSelectedAttempt(e.target.value)}
            >
              <option value="">Choose a student</option>
              {attempts.map(a => (
                <option key={a.attempt_id} value={a.attempt_id}>
                  {a.name} ({a.username || 'No username'}) — {a.status}
                </option>
              ))}
            </select>

            {loadingAttempts && (
              <p className="mt-3 text-sm text-slate-500">
                Loading student attempts...
              </p>
            )}

            {!loadingAttempts && attempts.length === 0 && (
              <p className="mt-3 text-sm text-slate-500">
                No student attempts found for this examination.
              </p>
            )}
          </section>

          {loadingReview && (
            <div className="card mt-4 text-sm text-slate-500">
              Loading student's answer review...
            </div>
          )}

          {review && !loadingReview && (
            <section className="mt-4 space-y-4">
              <div className="card">
                <h3 className="text-lg font-semibold text-navy">
                  Answer review: {review.student}
                </h3>
                <p className="text-sm text-slate-500">
                  {review.title} · {review.username || 'No username'}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Score</p>
                    <p className="text-xl font-bold">
                      {review.total ?? '—'} / {review.max ?? '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Correct</p>
                    <p className="text-xl font-bold">{review.correct ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Incorrect</p>
                    <p className="text-xl font-bold">{review.incorrect ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Unanswered</p>
                    <p className="text-xl font-bold">{review.unanswered ?? '—'}</p>
                  </div>
                </div>

                {review.pending && (
                  <p className="mt-3 text-sm text-amber-700">
                    Some theory answers are still awaiting marking.
                  </p>
                )}
              </div>

              {review.message && (
                <div className="card text-sm text-slate-600">
                  {review.message}
                </div>
              )}

              {(review.review || []).map((q, index) => (
                <article key={index} className="card">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-navy">
                      Question {index + 1}
                    </h4>
                    <span className="text-xs text-slate-500">
                      {q.qtype} · {q.marks ?? 0} marks
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-sm">
                    {q.text}
                  </p>

                  {q.image_path && (
                    <p className="mt-2 break-all text-xs text-slate-500">
                      Question image: {q.image_path}
                    </p>
                  )}

                  {q.options?.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {q.options.map(option => {
                        const isSelected = option.label === q.selected
                        const isCorrect = option.label === q.correct

                        return (
                          <div
                            key={option.label}
                            className={`rounded-lg border p-2 text-sm ${
                              isCorrect
                                ? 'border-green-500 bg-green-50'
                                : isSelected
                                  ? 'border-red-400 bg-red-50'
                                  : 'border-slate-200'
                            }`}
                          >
                            <span className="font-semibold">
                              {option.label}.
                            </span>{' '}
                            {option.text}

                            {isSelected && (
                              <span className="ml-2 text-xs font-semibold">
                                Student's answer
                              </span>
                            )}

                            {isCorrect && (
                              <span className="ml-2 text-xs font-semibold text-green-700">
                                Correct answer
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {q.text_answer && (
                    <div className="mt-3 rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold text-slate-500">
                        STUDENT'S WRITTEN ANSWER
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm">
                        {q.text_answer}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <p className="text-sm">
                      <b>Selected:</b> {q.selected || 'No option selected'}
                    </p>
                    <p className="text-sm">
                      <b>Correct:</b> {q.correct || 'Not available'}
                    </p>
                    <p className="text-sm">
                      <b>Marks awarded:</b> {q.awarded ?? 'Not marked'}
                      {' / '}{q.marks ?? '—'}
                    </p>
                  </div>

                  {q.comment && (
                    <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
                      <b>Examiner's comment:</b> {q.comment}
                    </div>
                  )}

                  {q.explanation && (
                    <div className="mt-3 rounded-lg bg-blue-50 p-3 text-sm">
                      <b>Explanation:</b> {q.explanation}
                    </div>
                  )}
                </article>
              ))}

              {review.review?.length === 0 && (
                <div className="card text-sm text-slate-500">
                  No question review is available for this attempt.
                </div>
              )}

              <div className="flex justify-end print:hidden">
                <button
                  className="btn-ghost"
                  onClick={() => setSelectedAttempt('')}
                >
                  Close answer review
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </AppShell>
  )
}
