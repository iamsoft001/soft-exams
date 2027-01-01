import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function EmailCampaign() {
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function call(action) {
    const { data, error } = await supabase.functions.invoke('send-new-year-campaign', {
      body: action === 'send' ? { action, confirmation } : { action },
    })
    if (error) {
      let message = error.message
      try { const detail = await error.context?.clone?.().json(); message = detail?.error || detail?.message || message } catch {}
      throw new Error(message)
    }
    if (data?.error) throw new Error(data.error)
    return data
  }

  async function refresh() {
    setLoading(true); setError('')
    try { setPreview(await call('preview')) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { refresh() }, [])

  async function send() {
    if (confirmation !== 'SEND 2027') return
    if (!window.confirm('Send the SOFT EXAMS New Year 2027 email to all eligible registered users? This cannot be recalled.')) return
    setSending(true); setError(''); setResult(null)
    try { setResult(await call('send')); await refresh() }
    catch (e) { setError(e.message) }
    finally { setSending(false) }
  }

  return (
    <AppShell title="New Year email campaign">
      <section className="card max-w-3xl space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-navy">SOFT EXAMS — Happy New Year 2027</h2>
          <p className="mt-1 text-sm text-slate-600">This campaign sends one individual email to each confirmed account with a valid email address. Recipient addresses are never exposed to other users.</p>
        </div>
        {loading ? <p className="text-sm text-slate-500">Counting eligible accounts…</p> : preview && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">Eligible accounts</div><div className="text-2xl font-bold text-navy">{preview.eligible}</div></div>
            <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">Already sent</div><div className="text-2xl font-bold text-navy">{preview.already_sent}</div></div>
            <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">Remaining</div><div className="text-2xl font-bold text-navy">{preview.remaining}</div></div>
          </div>
        )}
        {preview && <p className="text-xs text-slate-500">Unconfirmed accounts skipped: {preview.skipped_unconfirmed}. Preview does not send emails.</p>}
        <div className="rounded-lg border p-4 text-sm leading-7 text-slate-700">
          <strong>HAPPY NEW YEAR! 2027</strong><br/>
          A new year. New possibilities. Greater achievements.<br/><br/>
          Hello,<br/><br/>
          Happy New Year from everyone at SOFT EXAMS! Thank you for being part of our growing learning community. We appreciate your trust and support.<br/><br/>
          As we begin 2027, we wish you greater academic success, confidence, determination and outstanding results. May this year bring you closer to your educational goals.<br/><br/>
          Keep learning, keep practising and keep believing in your potential. Your success is worth working for!<br/><br/>
          Here's to a productive, successful and rewarding 2027!<br/><br/>
          Warm regards,<br/>SOFT EXAMS Team<br/><br/>
          SOFT EXAMS | Learn. Practise. Excel.
        </div>
        <label className="block text-sm font-medium text-slate-700">Type SEND 2027 to enable sending</label>
        <input className="input w-full max-w-sm" value={confirmation} onChange={e => setConfirmation(e.target.value)} placeholder="SEND 2027" />
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={refresh} disabled={loading || sending}>Refresh count</button>
          <button className="btn-primary" onClick={send} disabled={loading || sending || confirmation !== 'SEND 2027' || !preview?.remaining}>
            {sending ? 'Sending campaign…' : 'Send to eligible users'}
          </button>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        {result && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-800"><strong>Campaign run finished.</strong><p>Sent this run: {result.sent_this_run}</p><p>Failed: {result.failed}</p><p>Skipped (unconfirmed): {result.skipped_unconfirmed}</p></div>}
      </section>
    </AppShell>
  )
}
