
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import Logo from '../../components/Logo'

export default function ExamStart() {
  const { examId } = useParams()
  const nav = useNavigate()

  const [brief, setBrief] = useState(null)
  const [ready, setReady] = useState(false)
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.rpc('exam_brief', { p_exam: examId }).then(({ data, error }) => {
      if (error || !data) {
        setErr('This examination is not available to you.')
      } else {
        setBrief(data)
      }
      setReady(true)
    })
  }, [examId])

  const start = async () => {
    setBusy(true)
    setErr(null)

    const { data, error } = await supabase.rpc(
      'start_attempt',
      { p_exam: examId }
    )

    setBusy(false)

    if (error) {
      const message = error.message || 'Unable to start examination.'

      if (
        message.toLowerCase().includes('combination') ||
        message.toLowerCase().includes('subject')
      ) {
        setErr(
          'You need to select your required JAMB subject combination before starting this examination. Return to your dashboard to complete your selection.'
        )
      } else {
        setErr(message)
      }

      return
    }

    nav(`/exam/run/${data.id}`, { replace: true })
  }

  if (!ready) {
    return (
      <div className="p-10 text-center text-slate-500">
        Loading…
      </div>
    )
  }

  const finished = brief &&
    ['submitted', 'marked'].includes(brief.attempt_status)

  const isMock = brief?.kind === 'mock'

  const resuming = brief &&
    brief.attempt_status === 'in_progress'

  return (
    <div className="grid min-h-screen place-items-center bg-mist px-4 py-8">
      <div className="card w-full max-w-xl">
        <div className="mb-4 text-lg">
          <Logo />
        </div>

        {!brief ? (
          <div>
            <p className="text-red-600">{err}</p>
            <button
              className="btn-ghost mt-5 w-full"
              onClick={() => nav('/dashboard')}
            >
              ← Back to Dashboard
            </button>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold text-navy">
              {brief.title}
            </h1>

            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded bg-slate-50 p-2">
                <div className="font-bold">{brief.qcount}</div>
                questions
              </div>

              <div className="rounded bg-slate-50 p-2">
                <div className="font-bold">{brief.duration_minutes}</div>
                minutes
              </div>

              <div className="rounded bg-slate-50 p-2">
                <div className="font-bold">{brief.body}</div>
                format
              </div>
            </div>

            <h2 className="mt-4 font-semibold text-navy">
              Instructions
            </h2>

            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>
                The timer is controlled by the server. Refreshing or reconnecting does not reset it.
              </li>
              <li>
                Your answers are saved automatically. If your connection drops, they are kept on your device and sent when it returns.
              </li>
              <li>
                Use the number palette to move between questions and mark any you want to review.
              </li>
              <li>
                The exam submits automatically when time runs out.
              </li>
              <li>
                Leaving the tab or going offline is recorded and may be seen by your school.
              </li>
              {brief.kind === 'mock' ? (
                <li>
                  Leaving this Mock using Dashboard or browser Back submits it immediately. A submitted Mock cannot be resumed; starting again creates a fresh attempt.
                </li>
              ) : brief.kind === 'practice' ? (
                <li>
                  You can leave Practice and return later to continue from where you stopped.
                </li>
              ) : null}
              {brief.body === 'JAMB' && (
                <li>
                  Practice scores are simulated and are not official JAMB results.
                </li>
              )}
            </ul>

            {err && (
              <div className="mt-4 rounded bg-red-50 p-3 text-sm text-red-700">
                {err}
              </div>
            )}

            {finished && !isMock ? (
              <button
                className="btn-primary mt-5 w-full"
                onClick={() => nav(`/exam/result/${brief.attempt_id}`)}
              >
                You have submitted this exam: view result
              </button>
            ) : (
              <>
                {finished && isMock && (
                  <button
                    className="btn-ghost mt-4 w-full"
                    onClick={() => nav(`/exam/result/${brief.attempt_id}`)}
                  >
                    View previous Mock result
                  </button>
                )}

                {!resuming && (
                  <label className="mt-4 flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 accent-royal"
                      checked={agree}
                      onChange={e => setAgree(e.target.checked)}
                    />
                    I have read the instructions and I am ready to begin. The timer starts immediately.
                  </label>
                )}

                <button
                  className="btn-gold mt-4 w-full"
                  disabled={busy || (!resuming && !agree)}
                  onClick={start}
                >
                  {resuming
                    ? 'Resume examination'
                    : busy
                      ? 'Starting…'
                      : finished && isMock
                        ? 'Start a fresh Mock'
                        : 'Start examination'}
                </button>
              </>
            )}

            <button
              className="btn-ghost mt-3 w-full"
              onClick={() => nav('/dashboard')}
              disabled={busy}
            >
              ← Back to Dashboard
            </button>
          </>
        )}
      </div>
    </div>
  )
}
