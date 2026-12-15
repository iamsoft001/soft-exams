// Edge Function: reset a user's password or delete a user.
// Super admins may act on anyone except themselves. School admins may act only on students and teachers of their own school.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
function tempPassword(len = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  return Array.from(crypto.getRandomValues(new Uint32Array(len)), (n) => chars[n % chars.length]).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: u } = await caller.auth.getUser()
    if (!u.user) return json({ error: 'Not signed in' }, 401)
    const { data: me } = await admin.from('profiles').select('role, organisation_id').eq('id', u.user.id).single()
    const { action, user_id } = await req.json()
    if (!['reset_password', 'delete_user'].includes(action) || !user_id) return json({ error: 'Invalid request' }, 400)
    if (user_id === u.user.id) return json({ error: 'You cannot do this to your own account' }, 400)
    const { data: target } = await admin.from('profiles').select('id, role, organisation_id').eq('id', user_id).maybeSingle()
    if (!target) return json({ error: 'User not found' }, 404)

    const isSuper = me?.role === 'super_admin'
    const isSchool = me?.role === 'school_admin' && me.organisation_id && target.organisation_id === me.organisation_id && ['student', 'teacher'].includes(target.role)
    if (!isSuper && !isSchool) return json({ error: 'Not allowed' }, 403)

    if (action === 'reset_password') {
      const password = tempPassword()
      const { error } = await admin.auth.admin.updateUserById(user_id, { password })
      if (error) return json({ error: 'Could not reset password' }, 500)
      await admin.from('audit_logs').insert({ actor_id: u.user.id, action: 'reset_password', entity: 'profile', entity_id: user_id, detail: {} })
      return json({ password })
    }
    const { error } = await admin.auth.admin.deleteUser(user_id)
    if (error) return json({ error: 'Could not delete user' }, 500)
    await admin.from('audit_logs').insert({ actor_id: u.user.id, action: 'delete_user', entity: 'profile', entity_id: user_id, detail: { role: target.role } })
    return json({ ok: true })
  } catch {
    return json({ error: 'Server error' }, 500)
  }
})
