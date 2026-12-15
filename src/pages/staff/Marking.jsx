import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'
import RichText from '../../components/RichText'

export default function Marking() {
  const [items, setItems] = useState(null)
  const [vals, setVals] = useState({})
  const [errs, setErrs] = useState({})
  const load = () => supabase.rpc('pending_theory').then(({ data }) => setItems(data || []))
  useEffect(() => { load() }, [])
  const key = (i) => `${i.attempt_id}|${i.question_id}`

  const save = async (i) => {
    const v = vals[key(i)] || {}
    const { error } = await supabase.rpc('mark_theory', { p_attempt: i.attempt_id, p_question: i.question_id, p_marks: Number(v.marks), p_comment: v.comment || '' })
    if (error) return setErrs({ ...errs, [key(i)]: error.message })
    setItems(items.filter(x => key(x) !== key(i)))
  }
  return (
    <AppShell title="Marking queue">
      {items === null ? <p className="text-sm text-slate-500">Loading…</p> : items.length === 0 ? <div className="card text-sm text-slate-600">Nothing is waiting to be marked.</div> : (
        <div className="space-y-4">
          {items.map(i => (
            <div key={key(i)} className="card">
              <div className="text-xs text-slate-500">{i.exam} · {i.student}</div>
              <div className="mt-2 text-sm font-medium"><RichText text={i.text} /></div>
              <div className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm">{i.answer || <span className="text-slate-400">No answer given</span>}</div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input className="input w-28" type="number" min="0" max={i.marks} step="0.5" placeholder={`/ ${i.marks}`}
                  value={vals[key(i)]?.marks ?? ''} onChange={e => setVals({ ...vals, [key(i)]: { ...vals[key(i)], marks: e.target.value } })} />
                <input className="input flex-1" placeholder="Comment (optional)" value={vals[key(i)]?.comment ?? ''} onChange={e => setVals({ ...vals, [key(i)]: { ...vals[key(i)], comment: e.target.value } })} />
                <button className="btn-primary" disabled={vals[key(i)]?.marks === undefined || vals[key(i)]?.marks === ''} onClick={() => save(i)}>Save marks</button>
              </div>
              {errs[key(i)] && <p className="mt-1 text-xs text-red-600">{errs[key(i)]}</p>}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  )
}
