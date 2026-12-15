
import { useCallback, useEffect, useMemo, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function Deletions() {
  const [exams, setExams] = useState([])
  const [attempts, setAttempts] = useState([])
  const [students, setStudents] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setMessage(null)

    const [examResult, attemptResult, studentResult] = await Promise.all([
      supabase.from('examinations')
        .select('id,title,body,kind,organisation_id,owner_id,created_at')
        .order('created_at', { ascending: false })
        .limit(1000),

      supabase.from('examination_attempts')
        .select('id,examination_id,user_id,status,started_at,submitted_at')
        .order('started_at', { ascending: false })
        .limit(1000),

      supabase.from('profiles')
        .select('id,full_name,username,role')
        .eq('role', 'student')
        .limit(2000)
    ])

    if (examResult.error || attemptResult.error || studentResult.error) {
      setMessage(
        examResult.error?.message ||
        attemptResult.error?.message ||
        studentResult.error?.message ||
        'Could not load records.'
      )
    }

    setExams(examResult.data || [])
    setAttempts(attemptResult.data || [])
    setStudents(studentResult.data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const studentMap = useMemo(
    () => Object.fromEntries(students.map(s => [s.id, s])),
    [students]
  )

  const examMap = useMemo(
    () => Object.fromEntries(exams.map(e => [e.id, e])),
    [exams]
  )

  const schoolExams = exams.filter(
    e => e.kind === 'school' && e.organisation_id
  )

  const personalExams = exams.filter(
    e => e.owner_id && ['practice', 'mock'].includes(e.kind)
  )

  const filtered = (items, getText) => {
    const q = search.trim().toLowerCase()
    if (!q) return items
    return items.filter(item => getText(item).toLowerCase().includes(q))
  }

  const deleteRecord = async (type, id, description, rpc, args) => {
    if (!window.confirm(
      `Are you sure you want to delete ${description}?\n\nThis action cannot be undone.`
    )) return

    setBusy(id)
    setMessage(null)

    const { data, error } = await supabase.rpc(rpc, args)

    if (error || data?.success === false) {
      setMessage(error?.message || 'Deletion was unsuccessful.')
      setBusy('')
      return
    }

    setMessage(`${description} deleted successfully.`)
    await load()
    setBusy('')
  }

  const deleteSchoolExam = (exam) =>
    deleteRecord(
      'school',
      exam.id,
      `the school examination "${exam.title}" and all its attempts`,
      'admin_delete_school_exam',
      { p_exam: exam.id }
    )

  const deleteAttempt = (attempt) => {
    const student = studentMap[attempt.user_id]
    const exam = examMap[attempt.examination_id]
    const studentName = student?.full_name || 'Unknown student'

    return deleteRecord(
      'attempt',
      attempt.id,
      `${studentName}'s attempt for "${exam?.title || 'Unknown examination'}"`,
      'admin_delete_student_attempt',
      { p_attempt: attempt.id }
    )
  }

  const deletePersonalExam = (exam) => {
    const student = studentMap[exam.owner_id]
    const studentName = student?.full_name || 'Unknown student'

    return deleteRecord(
      'personal',
      exam.id,
      `${studentName}'s personal ${exam.kind} "${exam.title}"`,
      'admin_delete_student_practice',
      { p_exam: exam.id }
    )
  }

  const schoolList = filtered(schoolExams, e =>
    `${e.title} ${e.body} ${e.kind}`)

  const personalList = filtered(personalExams, e => {
    const s = studentMap[e.owner_id]
    return `${e.title} ${s?.full_name || ''} ${s?.username || ''} ${e.kind}`
  })

  const attemptList = filtered(attempts, a => {
    const s = studentMap[a.user_id]
    const e = examMap[a.examination_id]
    return `${s?.full_name || ''} ${s?.username || ''} ${e?.title || ''} ${a.status || ''}`
  })

  const formatDate = value =>
    value ? new Date(value).toLocaleString() : 'Not available'

  return (
    <AppShell title="Examination deletion centre">
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="card">
          <p className="text-sm text-slate-500">School examinations</p>
          <p className="text-2xl font-bold">{schoolExams.length}</p>
        </div>
        <div className="card">
          <p className="text-sm text-slate-500">Student attempts</p>
          <p className="text-2xl font-bold">{attempts.length}</p>
        </div>
        <div className="card">
          <p className="text-sm text-slate-500">Personal practice/mock</p>
          <p className="text-2xl font-bold">{personalExams.length}</p>
        </div>
      </div>

      <div className="card mb-5">
        <label className="mb-2 block text-sm font-medium">
          Search examinations or students
        </label>
        <input
          className="input w-full"
          placeholder="Enter examination title, student name or username..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <button className="btn-ghost mt-3" onClick={load} disabled={loading}>
          Refresh records
        </button>
      </div>

      {message && (
        <div className="card mb-4 text-sm text-red-700">
          {message}
        </div>
      )}

      {loading ? (
        <div className="card">Loading records...</div>
      ) : (
        <>
          <section className="card mb-5">
            <h2 className="mb-1 text-lg font-semibold text-navy">
              1. School examinations
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              Deletes the entire school examination, its attempts, answers and results.
              Shared question-bank questions are not deleted.
            </p>

            {schoolList.length === 0 && (
              <p className="text-sm text-slate-500">No matching school examinations.</p>
            )}

            <div className="divide-y">
              {schoolList.map(e => (
                <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{e.title}</p>
                    <p className="text-xs text-slate-500">
                      {e.body} · Created {formatDate(e.created_at)}
                    </p>
                    <p className="text-xs text-slate-400">
                      ID: {e.id}
                    </p>
                  </div>
                  <button
                    className="btn-ghost text-red-600"
                    disabled={!!busy}
                    onClick={() => deleteSchoolExam(e)}
                  >
                    {busy === e.id ? 'Deleting...' : 'Delete examination'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="card mb-5">
            <h2 className="mb-1 text-lg font-semibold text-navy">
              2. Individual student attempts
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              Deletes only the selected student's attempt and associated result.
              The examination remains available.
            </p>

            {attemptList.length === 0 && (
              <p className="text-sm text-slate-500">No matching attempts.</p>
            )}

            <div className="divide-y">
              {attemptList.map(a => {
                const student = studentMap[a.user_id]
                const exam = examMap[a.examination_id]

                return (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">
                        {student?.full_name || 'Unknown student'}
                      </p>
                      <p className="text-sm">{exam?.title || 'Unknown examination'}</p>
                      <p className="text-xs text-slate-500">
                        Username: {student?.username || 'N/A'} · Status: {a.status}
                      </p>
                      <p className="text-xs text-slate-400">
                        Started: {formatDate(a.started_at)}
                      </p>
                      <p className="text-xs text-slate-400">
                        Attempt ID: {a.id}
                      </p>
                    </div>
                    <button
                      className="btn-ghost text-red-600"
                      disabled={!!busy}
                      onClick={() => deleteAttempt(a)}
                    >
                      {busy === a.id ? 'Deleting...' : 'Delete attempt'}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="card mb-5">
            <h2 className="mb-1 text-lg font-semibold text-navy">
              3. Personal practice and mock examinations
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              Deletes the student's personal practice/mock examination and all attempts attached to it.
            </p>

            {personalList.length === 0 && (
              <p className="text-sm text-slate-500">No matching personal examinations.</p>
            )}

            <div className="divide-y">
              {personalList.map(e => {
                const student = studentMap[e.owner_id]

                return (
                  <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">{e.title}</p>
                      <p className="text-sm">
                        {student?.full_name || 'Unknown student'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {e.body} · {e.kind} · {student?.username || 'No username'}
                      </p>
                      <p className="text-xs text-slate-400">
                        Created: {formatDate(e.created_at)}
                      </p>
                    </div>
                    <button
                      className="btn-ghost text-red-600"
                      disabled={!!busy}
                      onClick={() => deletePersonalExam(e)}
                    >
                      {busy === e.id ? 'Deleting...' : 'Delete practice/mock'}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        </>
      )}
    </AppShell>
  )
}
