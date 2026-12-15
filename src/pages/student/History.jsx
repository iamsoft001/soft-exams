
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

const PAGE = 10

export default function History() {
  const { session } = useAuth()
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function loadHistory() {
      if (!session?.user?.id) {
        setLoading(false)
        return
      }

      setLoading(true)
      setError('')

      const { data, count, error } = await supabase
        .from('results')
        .select(`
          attempt_id,
          user_id,
          total_score,
          max_score,
          correct,
          incorrect,
          unanswered,
          marked_at,
          is_simulated,
          examination_attempts!inner(
            examinations!inner(title, body, results_released)
          )
        `, { count: 'exact' })
        .eq('user_id', session.user.id)
        .order('marked_at', { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1)

      if (!active) return

      if (error) {
        setError(error.message)
        setRows([])
        setTotal(0)
      } else {
        setRows(data || [])
        setTotal(count || 0)
      }

      setLoading(false)
    }

    loadHistory()

    return () => { active = false }
  }, [page, session?.user?.id])

  return (
    <AppShell title="Examination history">
      <div className="card overflow-x-auto">
        {loading ? (
          <p className="text-sm text-slate-500">Loading examination history…</p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-600">
            No examination results found yet.
          </p>
        ) : (
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">Date</th>
                <th>Examination</th>
                <th>Score</th>
                <th>Correct</th>
                <th>Wrong</th>
                <th>Skipped</th>
                <th>Result</th>
              </tr>
            </thead>

            <tbody>
              {rows.map(r => {
                const ex = r.examination_attempts?.examinations

                return (
                  <tr key={r.attempt_id} className="border-t">
                    <td className="py-3">
                      {r.marked_at
                        ? new Date(r.marked_at).toLocaleDateString()
                        : '—'}
                    </td>

                    <td>
                      {ex ? `${ex.body}: ${ex.title}` : 'Examination'}
                    </td>

                    <td className="font-medium">
                      {r.total_score}/{r.max_score}
                      {r.is_simulated && ' (simulated)'}
                    </td>

                    <td>{r.correct}</td>
                    <td>{r.incorrect}</td>
                    <td>{r.unanswered}</td>

                    <td>
                      <Link
                        to={`/exam/result/${r.attempt_id}`}
                        className="font-medium text-royal hover:underline"
                      >
                        View result
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {total > PAGE && (
        <div className="mt-3 flex items-center gap-2">
          <button
            className="btn-ghost"
            disabled={page === 0}
            onClick={() => setPage(p => p - 1)}
          >
            Previous
          </button>

          <button
            className="btn-ghost"
            disabled={(page + 1) * PAGE >= total}
            onClick={() => setPage(p => p + 1)}
          >
            Next
          </button>

          <span className="text-xs text-slate-500">
            Page {page + 1} of {Math.ceil(total / PAGE)}
          </span>
        </div>
      )}
    </AppShell>
  )
}
