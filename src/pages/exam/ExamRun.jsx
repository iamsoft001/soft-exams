import { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import RichText, { QuestionImage } from '../../components/RichText'

const fmt = (s) => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}` }

export default function ExamRun() {
  const { attemptId } = useParams()
  const nav = useNavigate()
  const storeKey = `softexams:${attemptId}`
  const [info, setInfo] = useState(null)
  const [mode, setMode] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [qs, setQs] = useState([])
  const [ans, setAns] = useState({})              // qid -> { label, text, flag }
  const [idx, setIdx] = useState(0)
  const [remaining, setRemaining] = useState(null)
  const [save, setSave] = useState('saved')       // saved | saving | offline
  const [confirm, setConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState(null)
  // JAMB calculator
const [calcOpen, setCalcOpen] = useState(false)
const [calcDisplay, setCalcDisplay] = useState('0')
const [calcPrevious, setCalcPrevious] = useState(null)
const [calcOperator, setCalcOperator] = useState(null)
const [calcNewNumber, setCalcNewNumber] = useState(false)

const calcInput = (value) => {
  if (calcNewNumber) {
    setCalcDisplay(value === '.' ? '0.' : value)
    setCalcNewNumber(false)
    return
  }
  setCalcDisplay(old =>
    value === '.' && old.includes('.')
      ? old
      : old === '0' && value !== '.'
        ? value
        : old + value
  )
}

const calcClear = () => {
  setCalcDisplay('0')
  setCalcPrevious(null)
  setCalcOperator(null)
  setCalcNewNumber(false)
}

const calcChooseOperator = (op) => {
  const current = Number(calcDisplay)
  if (calcOperator && calcPrevious !== null && !calcNewNumber) {
    const result = calculate(calcPrevious, current, calcOperator)
    setCalcDisplay(String(result))
    setCalcPrevious(result)
  } else {
    setCalcPrevious(current)
  }
  setCalcOperator(op)
  setCalcNewNumber(true)
}

const calculate = (a, b, op) => {
  if (op === '+') return a + b
  if (op === '-') return a - b
  if (op === '×') return a * b
  if (op === '÷') return b === 0 ? 0 : a / b
  return b
}

const calcEquals = () => {
  if (calcOperator === null || calcPrevious === null) return
  const result = calculate(calcPrevious, Number(calcDisplay), calcOperator)
  setCalcDisplay(String(Number(result.toFixed(8))))
  setCalcPrevious(null)
  setCalcOperator(null)
  setCalcNewNumber(true)
}

const calcPercent = () => {
  setCalcDisplay(String(Number(calcDisplay) / 100))
}
  const offset = useRef(0)
  const deadline = useRef(0)
  const queue = useRef({})
  const timer = useRef(null)
  const submitted = useRef(false)
  const leavingRef = useRef(false)

  const persist = () => { try { localStorage.setItem(storeKey, JSON.stringify(queue.current)) } catch { /* storage may be full or blocked */ } }
  const toResult = useCallback(() => { try { localStorage.removeItem(storeKey) } catch { /* ignore */ } nav(`/exam/result/${attemptId}`, { replace: true }) }, [attemptId, nav, storeKey])

  const flush = useCallback(async () => {
    const entries = Object.entries(queue.current)
    if (entries.length === 0) return true
    const sent = entries.map(([q, a]) => ({ q, ...a }))
    setSave('saving')
    const { error } = await supabase.rpc('save_answers', { p_attempt: attemptId, p_answers: sent })
    if (error) {
      if (/closed/i.test(error.message)) { toResult(); return false }
      setSave('offline'); return false
    }
    // clear only entries that did not change while the request was in flight
    sent.forEach(s => { const cur = queue.current[s.q]; if (cur && cur.label === s.label && cur.text === s.text && cur.flag === s.flag) delete queue.current[s.q] })
    persist(); setSave(Object.keys(queue.current).length ? 'saving' : 'saved'); return true
  }, [attemptId, toResult])

  const goDashboard = async () => {
    if (leavingRef.current) return
    leavingRef.current = true
    setLeaving(true)

    // Practice remains resumable, including when the student is temporarily offline.
    const synced = await flush()

    if (mode === 'mock') {
      // A Mock exit is final. Do not close it until queued answers are synced.
      if (!synced) {
        leavingRef.current = false
        setLeaving(false)
        setErr('Your answers are not fully synced. Reconnect to the internet and try leaving the Mock again.')
        return
      }

      submitted.current = true
      const { error } = await supabase.rpc('exit_mock_attempt', {
        p_attempt: attemptId
      })

      if (error) {
        submitted.current = false
        leavingRef.current = false
        setLeaving(false)
        setErr(`Could not submit this Mock: ${error.message}`)
        return
      }

      try { localStorage.removeItem(storeKey) } catch { /* ignore */ }
    }

    nav('/dashboard', { replace: true })
  }

  const schedule = (ms) => { clearTimeout(timer.current); timer.current = setTimeout(flush, ms) }
  const update = (q, patch, ms = 400) => {
    const next = { label: null, text: '', flag: false, ...ans[q.id], ...patch }
    setAns(a => ({ ...a, [q.id]: next }))
    queue.current[q.id] = next; persist(); setSave('saving'); schedule(ms)
  }

 
const submit = useCallback(async () => {
  if (submitted.current) return

  submitted.current = true
  setSubmitting(true)
  setErr(null)

  let answersSaved = false

  // Save pending answers before submitting.
  for (let i = 0; i < 6; i++) {
    answersSaved = await flush()

    if (answersSaved) break

    if (i < 5) {
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
  }

  // Never submit if answers could not be saved.
  if (!answersSaved) {
    submitted.current = false
    setSubmitting(false)
    setErr('Your answers could not be saved. Check your connection and try again.')
    return
  }

  const { error } = await supabase.rpc('submit_attempt', {
    p_attempt: attemptId
  })

  if (error) {
    submitted.current = false
    setSubmitting(false)
    setErr(`Submission failed: ${error.message}`)
    return
  }

  toResult()
}, [attemptId, flush, toResult])


  // load
  useEffect(() => {
    (async () => {
      const [{ data, error }, { data: attemptMode, error: modeError }] = await Promise.all([
        supabase.rpc('get_attempt_questions', { p_attempt: attemptId }),
        supabase.rpc('get_attempt_mode', { p_attempt: attemptId })
      ])
      if (error || modeError) return setErr('Could not load this examination.')
      if (data.status !== 'in_progress') return toResult()
      setMode(attemptMode)
      offset.current = new Date(data.server_now).getTime() - Date.now()
      deadline.current = new Date(data.deadline).getTime()
      const base = {}
      data.questions.forEach(q => { base[q.id] = { label: q.selected || null, text: q.text_answer || '', flag: q.flagged } })
      let local = {}; try { local = JSON.parse(localStorage.getItem(storeKey) || '{}') } catch { /* ignore */ }
      queue.current = local
      setAns({ ...base, ...local }); setQs(data.questions); setInfo(data)
      if (Object.keys(local).length) schedule(300)
    })()
    return () => clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId])

  // countdown from the server deadline, auto-submit at zero
  useEffect(() => {
    if (!info) return
    const tick = () => {
      const left = Math.round((deadline.current - (Date.now() + offset.current)) / 1000)
      setRemaining(left)
      if (left <= 0) submit()
    }
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t)
  }, [info, submit])

  // reconnect handling, periodic flush, integrity events, leave warning
  useEffect(() => {
    if (!info) return
    const log = (e) => supabase.rpc('log_attempt_event', { p_attempt: attemptId, p_event: e }).then(() => {}, () => {})
    const on = () => { log('online'); flush() }
    const off = () => { setSave('offline'); log('offline') }
    const vis = () => log(document.hidden ? 'tab_hidden' : 'tab_visible')
    const leave = (e) => { if (!submitted.current) { e.preventDefault(); e.returnValue = '' } }
    const back = () => {
      if (mode === 'mock' && !submitted.current) {
        // Keep the active Mock route in place until its exit submission finishes.
        window.history.pushState({ softExamMockGuard: true }, '', window.location.href)
        goDashboard()
      }
    }
    if (mode === 'mock') {
      window.history.pushState({ softExamMockGuard: true }, '', window.location.href)
      window.addEventListener('popstate', back)
    }
    window.addEventListener('online', on); window.addEventListener('offline', off)
    document.addEventListener('visibilitychange', vis); window.addEventListener('beforeunload', leave)
    const iv = setInterval(flush, 15000)
    return () => {
      window.removeEventListener('online', on); window.removeEventListener('offline', off)
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('beforeunload', leave)
      window.removeEventListener('popstate', back); clearInterval(iv)
    }
  }, [info, attemptId, flush, mode])

  if (err && !info) return <div className="p-10 text-center text-red-600">{err}</div>
  if (!info) return <div className="p-10 text-center text-slate-500">Loading examination…</div>

  const q = qs[idx]; const a = ans[q.id] || {}
  const answered = (x) => (x.qtype === 'objective' ? !!ans[x.id]?.label : !!ans[x.id]?.text?.trim())
  const nAnswered = qs.filter(answered).length
  const nFlag = qs.filter(x => ans[x.id]?.flag).length
  const low = remaining !== null && remaining < 300
  const isJamb = String(info.body || '').toUpperCase().includes('JAMB')

  return (
    <div className="min-h-screen bg-mist">
      <header className="sticky top-0 z-10 bg-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="truncate text-sm font-semibold">{info.title}</div>
          <div className="flex items-center gap-2 text-sm">
            <button type="button" onClick={goDashboard} disabled={leaving || submitting} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-semibold hover:bg-white/10 disabled:opacity-50 sm:text-sm">{leaving ? (mode === 'mock' ? 'Submitting Mock…' : 'Leaving…') : 'Dashboard'}</button>
            <span className={`hidden rounded px-2 py-0.5 text-xs sm:inline ${save === 'offline' ? 'bg-red-600' : 'bg-white/15'}`}>{save === 'offline' ? 'Offline: answers kept on this device' : save === 'saving' ? 'Saving…' : 'Saved'}</span>
            <div className="relative flex items-center gap-2">
  {isJamb && (
    <button
      type="button"
      onClick={() => setCalcOpen(v => !v)}
      className="rounded-lg bg-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/25"
    >
      🖩 Calculator
    </button>
  )}

  <span className={`rounded-lg px-3 py-1 font-mono text-base font-bold ${low ? 'bg-red-600' : 'bg-royal'}`}>
    {remaining === null ? '--:--' : fmt(remaining)}
  </span>

  {calcOpen && isJamb && (
    <div className="absolute right-0 top-full z-50 mt-3 w-64 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <b className="text-sm">JAMB Calculator</b>
        <button
          type="button"
          onClick={() => setCalcOpen(false)}
          className="rounded px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
        >
          ×
        </button>
      </div>

      <div className="mb-3 overflow-hidden rounded-lg bg-slate-900 p-3 text-right font-mono text-2xl text-white">
        {calcDisplay}
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[
          ['C', calcClear, 'bg-red-100 text-red-700'],
          ['%', calcPercent, 'bg-slate-200'],
          ['÷', () => calcChooseOperator('÷'), 'bg-blue-100 text-blue-700'],
          ['×', () => calcChooseOperator('×'), 'bg-blue-100 text-blue-700'],
          ['7', () => calcInput('7')],
          ['8', () => calcInput('8')],
          ['9', () => calcInput('9')],
          ['-', () => calcChooseOperator('-'), 'bg-blue-100 text-blue-700'],
          ['4', () => calcInput('4')],
          ['5', () => calcInput('5')],
          ['6', () => calcInput('6')],
          ['+', () => calcChooseOperator('+'), 'bg-blue-100 text-blue-700'],
          ['1', () => calcInput('1')],
          ['2', () => calcInput('2')],
          ['3', () => calcInput('3')],
          ['=', calcEquals, 'bg-royal text-white'],
          ['0', () => calcInput('0')],
          ['.', () => calcInput('.')],
        ].map(([label, action, style], i) => (
          <button
            key={i}
            type="button"
            onClick={action}
            className={`rounded-lg p-3 text-sm font-bold shadow-sm hover:brightness-95 ${style || 'bg-slate-100'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )}
</div>
          </div>
        </div>
      </header>

      {err && <div className="mx-auto mt-3 max-w-6xl rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-4 lg:grid-cols-[1fr_280px]">
        <main className="card">
          <div className="mb-3 flex items-center justify-between text-sm text-slate-500">
            <span>Question {idx + 1} of {qs.length} · {q.subject} · {q.marks} mark{q.marks > 1 ? 's' : ''}</span>
            <button className={`rounded px-2 py-1 text-xs ${a.flag ? 'bg-gold text-navy' : 'border border-slate-300'}`} onClick={() => update(q, { flag: !a.flag })}>{a.flag ? 'Marked for review' : 'Mark for review'}</button>
          </div>
          <div className="text-base leading-relaxed"><RichText text={q.text} /></div>
          {q.image_path && <div className="mt-3"><QuestionImage path={q.image_path} className="max-h-72 rounded border" /></div>}

          {q.qtype === 'objective' ? (
            <div className="mt-4 space-y-2">
              {q.options.map(o => (
                <label key={o.label} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${a.label === o.label ? 'border-royal bg-royal/5' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input type="radio" name={q.id} className="mt-1 accent-royal" checked={a.label === o.label}
                    onChange={() => update(q, { label: o.label })} onClick={() => a.label === o.label && update(q, { label: null })} />
                  <span className="text-sm"><b className="mr-1">{o.label}.</b><RichText text={o.text} /></span>
                </label>
              ))}
              <p className="text-xs text-slate-400">Click a selected option again to clear it.</p>
            </div>
          ) : (
            <textarea className="input mt-4 h-56" placeholder="Type your answer here" value={a.text || ''} onChange={e => update(q, { text: e.target.value }, 1200)}
              onPaste={() => supabase.rpc('log_attempt_event', { p_attempt: attemptId, p_event: 'paste' }).then(() => {}, () => {})} />
          )}

          <div className="mt-6 flex items-center justify-between">
            <button className="btn-ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Previous</button>
            {idx < qs.length - 1
              ? <button className="btn-primary" onClick={() => setIdx(idx + 1)}>Next</button>
              : <button className="btn-gold" onClick={() => setConfirm(true)}>Finish</button>}
          </div>
        </main>

        <aside className="card h-fit">
          <div className="mb-2 flex justify-between text-xs text-slate-500"><span>{nAnswered}/{qs.length} answered</span><span>{nFlag} flagged</span></div>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-5">
            {qs.map((x, i) => (
              <button key={x.id} onClick={() => setIdx(i)}
                className={`h-9 rounded text-xs font-semibold ${answered(x) ? 'bg-royal text-white' : 'border border-slate-300 bg-white text-slate-700'} ${ans[x.id]?.flag ? 'ring-2 ring-gold' : ''} ${i === idx ? 'outline outline-2 outline-navy' : ''}`}>{i + 1}</button>
            ))}
          </div>
          <button className="btn-gold mt-4 w-full" onClick={() => setConfirm(true)}>Submit examination</button>
        </aside>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-black/50 px-4">
          <div className="card w-full max-w-sm">
            <h2 className="text-lg font-bold text-navy">Submit your examination?</h2>
            <p className="mt-2 text-sm text-slate-600">{qs.length - nAnswered} unanswered, {nFlag} marked for review. You cannot change answers after submitting.</p>
            {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
            <div className="mt-4 flex gap-2">
              <button className="btn-ghost flex-1" disabled={submitting} onClick={() => setConfirm(false)}>Keep working</button>
              <button className="btn-primary flex-1" disabled={submitting} onClick={submit}>{submitting ? 'Submitting…' : 'Submit'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
