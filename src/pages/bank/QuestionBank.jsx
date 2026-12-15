
import { useEffect, useState, useCallback } from 'react'
import AppShell from '../../components/AppShell'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import QuestionForm from './QuestionForm'
import QuestionImport from './QuestionImport'
import RichText from '../../components/RichText'

const PAGE = 20

const KIND = {
  verified_past: 'Verified past',
  original_practice: 'Original practice',
  admin_created: 'Admin-created'
}

export default function QuestionBank() {
  const { profile } = useAuth()
  const [tab, setTab] = useState('list')
  const [editId, setEditId] = useState(null)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [f, setF] = useState({
    body: '', kind: '', status: '', year: '', q: ''
  })
  const [history, setHistory] = useState([])
  const [note, setNote] = useState(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)

    let q = supabase
      .from('questions')
      .select(
        'id, body, qtype, body_text, exam_year, status, source_kind, difficulty, subjects(name)',
        { count: 'exact' }
      )

    if (f.body) q = q.eq('body', f.body)
    if (f.kind) q = q.eq('source_kind', f.kind)
    if (f.status) q = q.eq('status', f.status)
    if (f.year) q = q.eq('exam_year', Number(f.year))
    if (f.q.trim()) {
      q = q.ilike(
        'body_text',
        `%${f.q.trim().replace(/[%_]/g, '')}%`
      )
    }

    const { data, count, error } = await q
      .order('created_at', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1)

    if (error) {
      setNote(error.message)
      setRows([])
      setTotal(0)
      setLoading(false)
      return
    }

    const questions = data || []
    const ids = questions.map(q => q.id)

    let options = []

    if (ids.length) {
      const { data: optionData, error: optionError } = await supabase
        .from('question_options')
        .select('id, question_id, label, option_text')
        .in('question_id', ids)
        .order('label', { ascending: true })

      if (optionError) {
        setNote(`Could not load question options: ${optionError.message}`)
      } else {
        options = optionData || []
      }
    }

    const grouped = {}

    options.forEach(option => {
      if (!grouped[option.question_id]) {
        grouped[option.question_id] = []
      }

      grouped[option.question_id].push(option)
    })

    setRows(
      questions.map(question => ({
        ...question,
        options: grouped[question.id] || []
      }))
    )

    setTotal(count || 0)
    setLoading(false)
  }, [f, page])

  useEffect(() => {
    if (tab === 'list') load()
  }, [tab, load])

  useEffect(() => {
    if (tab === 'history') {
      supabase
        .from('question_imports')
        .select(
          'id, filename, body, total_rows, imported, duplicates, failed, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(50)
        .then(({ data }) => setHistory(data || []))
    }
  }, [tab])

  const del = async (id) => {
    if (!window.confirm(
      'Delete this question permanently? Examinations that used it are affected.'
    )) return

    const { error } = await supabase
      .from('questions')
      .delete()
      .eq('id', id)

    if (error) {
      setNote(error.message)
      return
    }

    load()
  }

  const approve = async () => {
    if (!window.confirm(
      'Approve ALL pending platform practice questions? Only do this after you have reviewed them.'
    )) return

    const { data, error } = await supabase.rpc(
      'approve_pending_questions',
      { p_body: f.body || null }
    )

    setNote(
      error
        ? error.message
        : `${data} questions approved and now visible to students.`
    )

    load()
  }

  const setFilter = (k) => (e) => {
    setPage(0)
    setF({ ...f, [k]: e.target.value })
  }

  const tabBtn = (id, label) => (
    <button
      key={id}
      onClick={() => {
        setTab(id)
        setEditId(null)
      }}
      className={tab === id ? 'btn-primary' : 'btn-ghost'}
    >
      {label}
    </button>
  )

  return (
    <AppShell title="Question bank">
      <div className="mb-4 flex flex-wrap gap-2">
        {tabBtn('list', 'Questions')}

        <button
          onClick={() => {
            setEditId(null)
            setTab('form')
          }}
          className={tab === 'form' ? 'btn-primary' : 'btn-ghost'}
        >
          Add question
        </button>

        {tabBtn('import', 'Bulk import')}
        {tabBtn('history', 'Import history')}
      </div>

      {tab === 'form' && (
        <QuestionForm
          editId={editId}
          onDone={() => {
            setEditId(null)
            setTab('list')
          }}
        />
      )}

      {tab === 'import' && (
        <QuestionImport
          isSuper={profile.role === 'super_admin'}
          onDone={() => setTab('list')}
        />
      )}

      {tab === 'history' && (
        <div className="card overflow-x-auto">
          {history.length === 0 ? (
            <p className="text-sm text-slate-600">No imports yet.</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Date</th>
                  <th>File</th>
                  <th>Rows</th>
                  <th>Imported</th>
                  <th>Duplicates</th>
                  <th>Errors</th>
                </tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <tr key={h.id} className="border-t">
                    <td className="py-2">
                      {new Date(h.created_at).toLocaleString()}
                    </td>
                    <td>{h.filename}</td>
                    <td>{h.total_rows}</td>
                    <td>{h.imported}</td>
                    <td>{h.duplicates}</td>
                    <td>{h.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'list' && (
        <>
          <div className="card mb-4 grid gap-2 sm:grid-cols-5">
            <select
              className="input"
              value={f.body}
              onChange={setFilter('body')}
            >
              <option value="">All bodies</option>
              <option>JAMB</option>
              <option>WAEC</option>
              <option>NECO</option>
            </select>

            <select
              className="input"
              value={f.kind}
              onChange={setFilter('kind')}
            >
              <option value="">All sources</option>
              {Object.entries(KIND).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>

            <select
              className="input"
              value={f.status}
              onChange={setFilter('status')}
            >
              <option value="">Any status</option>
              <option>draft</option>
              <option>pending</option>
              <option>verified</option>
              <option>rejected</option>
            </select>

            <input
              className="input"
              type="number"
              placeholder="Year"
              value={f.year}
              onChange={setFilter('year')}
            />

            <input
              className="input"
              placeholder="Search text"
              value={f.q}
              onChange={setFilter('q')}
            />
          </div>

          {profile.role === 'super_admin' && (
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <button className="btn-ghost" onClick={approve}>
                Approve all pending practice questions
                {f.body ? ` (${f.body})` : ''}
              </button>
              {note && (
                <span className="text-sm text-slate-600">{note}</span>
              )}
            </div>
          )}

          {loading && (
            <p className="mb-3 text-sm text-slate-500">
              Loading questions...
            </p>
          )}

          <div className="card divide-y">
            {!loading && rows.length === 0 && (
              <p className="text-sm text-slate-600">
                No questions match.
              </p>
            )}

            {rows.map(r => (
              <div
                key={r.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 text-sm">
                  <div className="line-clamp-2">
                    <RichText text={r.body_text} />
                  </div>

                  {r.options.length > 0 && (
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                      {r.options.map(option => (
                        <div
                          key={option.id}
                          className="rounded bg-slate-50 px-3 py-2 text-slate-700"
                        >
                          <strong>{option.label}.</strong>{' '}
                          <RichText text={option.option_text} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                    <span>{r.body}</span>
                    <span>{r.subjects?.name}</span>
                    {r.exam_year && <span>{r.exam_year}</span>}
                    <span>{r.qtype}</span>
                    <span>{KIND[r.source_kind]}</span>
                    <span>{r.status}</span>
                  </div>
                </div>

                <div className="flex shrink-0 gap-3 text-sm">
                  <button
                    className="text-royal hover:underline"
                    onClick={() => {
                      setEditId(r.id)
                      setTab('form')
                    }}
                  >
                    Edit
                  </button>

                  <button
                    className="text-red-600 hover:underline"
                    onClick={() => del(r.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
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
                Page {page + 1} of {Math.ceil(total / PAGE)} · {total} questions
              </span>
            </div>
          )}
        </>
      )}
    </AppShell>
  )
}
