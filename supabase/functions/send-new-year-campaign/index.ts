import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const CAMPAIGN = 'soft-exams-new-year-2027'

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function emailHtml(name?: string) {
  const safeName = (name || 'there').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]!))
  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172554;line-height:1.7">
    <div style="background:#10265c;padding:35px 20px;text-align:center;border-radius:12px">
      <h1 style="color:#fff;font-size:36px;margin:0">HAPPY NEW YEAR!</h1>
      <h2 style="color:#facc15;font-size:48px;margin:8px 0">2027</h2>
      <p style="color:#fff">A new year. New possibilities. Greater achievements.</p>
    </div>
    <div style="padding:25px 15px">
      <p>Hello ${safeName},</p>
      <p>Happy New Year from everyone at <strong>SOFT EXAMS!</strong></p>
      <p>Thank you for being part of our growing learning community. We appreciate your trust and support.</p>
      <p>As we begin 2027, we wish you greater academic success, confidence, determination and outstanding results. May this year bring you closer to your educational goals.</p>
      <p>Keep learning, keep practising and keep believing in your potential. Your success is worth working for!</p>
      <p>Here's to a productive, successful and rewarding 2027!</p>
      <p>Warm regards,<br/><strong>SOFT EXAMS Team</strong></p>
    </div>
    <div style="background:#f1f5f9;padding:18px;text-align:center;border-radius:8px">
      <p style="margin:0;font-size:13px;color:#64748b">SOFT EXAMS | Learn. Practise. Excel.</p>
    </div>
  </div>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const resendKey = Deno.env.get('RESEND_API_KEY')
    if (!resendKey) return json({ error: 'RESEND_API_KEY is not configured' }, 500)

    const authorization = req.headers.get('Authorization') || ''
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
    const { data: authData, error: authError } = await caller.auth.getUser()
    if (authError || !authData.user) return json({ error: 'Sign in required' }, 401)

    const admin = createClient(url, serviceKey)
    const { data: profile, error: profileError } = await admin
      .from('profiles').select('role').eq('id', authData.user.id).single()
    if (profileError || profile?.role !== 'super_admin') return json({ error: 'Super administrator access required' }, 403)

    const body = await req.json().catch(() => ({}))
    const action = body?.action
    if (!['preview', 'send'].includes(action)) return json({ error: 'Invalid action' }, 400)
    if (action === 'send' && body?.confirmation !== 'SEND 2027') {
      return json({ error: 'Type SEND 2027 to confirm the campaign' }, 400)
    }

    let page = 1
    const perPage = 500
    let eligible = 0
    let alreadySent = 0
    let sent = 0
    let failed = 0
    let skippedUnconfirmed = 0
    const errors: string[] = []

    while (true) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage })
      if (error) return json({ error: 'Could not retrieve registered users', details: error.message }, 500)
      const users = data.users || []
      for (const user of users) {
        if (user.is_anonymous || !validEmail(user.email)) continue
        if (!user.email_confirmed_at) { skippedUnconfirmed++; continue }
        eligible++

        const { data: existing } = await admin
          .from('email_campaign_deliveries')
          .select('status')
          .eq('campaign_key', CAMPAIGN)
          .eq('user_id', user.id)
          .maybeSingle()

        if (existing?.status === 'sent') {
          alreadySent++
          continue
        }
        if (action === 'preview') continue

        const { error: upsertError } = await admin
          .from('email_campaign_deliveries')
          .upsert({
            campaign_key: CAMPAIGN,
            user_id: user.id,
            email: user.email!,
            status: 'pending',
            error_message: null,
          }, { onConflict: 'campaign_key,user_id' })
        if (upsertError) {
          failed++
          errors.push(user.id + ': unable to create delivery record')
          continue
        }

        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `${CAMPAIGN}-${user.id}`,
          },
          body: JSON.stringify({
            from: 'SOFT EXAMS <hello@mail.softcreativegroup.com>',
            to: [user.email],
            subject: 'Happy New Year 2027! 🎉 | SOFT EXAMS',
            html: emailHtml(typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : undefined),
          }),
        })
        const result = await response.json().catch(() => ({}))
        if (response.ok) {
          const { error: updateError } = await admin.from('email_campaign_deliveries')
            .update({ status: 'sent', resend_email_id: result.id || null, sent_at: new Date().toISOString(), error_message: null })
            .eq('campaign_key', CAMPAIGN).eq('user_id', user.id)
          if (updateError) {
            failed++
            errors.push(user.id + ': email accepted but delivery record update failed')
          } else sent++
        } else {
          failed++
          const message = String(result?.message || result?.name || 'Resend rejected the email').slice(0, 500)
          await admin.from('email_campaign_deliveries')
            .update({ status: 'failed', error_message: message })
            .eq('campaign_key', CAMPAIGN).eq('user_id', user.id)
          errors.push(user.id + ': ' + message)
        }
      }
      if (users.length < perPage) break
      page++
    }

    return json(action === 'preview'
      ? { campaign: CAMPAIGN, eligible, already_sent: alreadySent, remaining: eligible - alreadySent, skipped_unconfirmed: skippedUnconfirmed, note: 'Only confirmed accounts with valid email addresses are counted. No emails were sent.' }
      : { campaign: CAMPAIGN, eligible, already_sent_before_or_skipped: alreadySent, sent_this_run: sent, failed, skipped_unconfirmed: skippedUnconfirmed, errors: errors.slice(0, 20) })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected server error' }, 500)
  }
})
