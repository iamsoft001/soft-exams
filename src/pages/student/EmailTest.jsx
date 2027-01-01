import { useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function EmailTest() {
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function sendTest() {
    setSending(true)
    setResult(null)
    setError('')

    try {
      const { data, error: invokeError } = await supabase.functions.invoke(
        'send-new-year-test',
        { body: {} }
      )

      if (invokeError) throw invokeError
      if (data?.error) throw new Error(data.error)

      setResult(data)
    } catch (err) {
      setError(err?.message || 'Could not send the test email.')
    } finally {
      setSending(false)
    }
  }

  return (
    <AppShell title="New Year email test">
      <section className="card max-w-2xl">
        <h2 className="text-lg font-semibold text-navy">Send a test greeting</h2>
        <p className="mt-2 text-sm text-slate-600">
          This sends one New Year greeting to the email address on your currently
          signed-in SOFT EXAMS account. It does not send to other students.
        </p>
        <button
          type="button"
          onClick={sendTest}
          disabled={sending}
          className="btn-primary mt-5 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {sending ? 'Sending test email…' : 'Send test email to my account'}
        </button>
        {result && (
          <div className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
            <strong>Test email sent.</strong>
            <p>Recipient: {result.recipient}</p>
            <p>Email ID: {result.email_id}</p>
            <p>Check your inbox and spam folder.</p>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <strong>Test failed:</strong> {error}
          </div>
        )}
      </section>
    </AppShell>
  )
}
