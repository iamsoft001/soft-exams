import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const authHeader = req.headers.get('Authorization')

    if (!authHeader) return respond({ error: 'Not authenticated.' }, 401)

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: userData, error: authError } = await userClient.auth.getUser()

    if (authError || !userData.user) {
      return respond({ error: 'Invalid session.' }, 401)
    }

    const adminClient = createClient(url, serviceKey)
    const userId = userData.user.id

    const { username } = await req.json()
    const cleanUsername = String(username ?? '').trim().toLowerCase()

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      return respond({
        error: 'Username must be 3–20 characters and contain only letters, numbers or underscores.',
      }, 400)
    }

    const { data: existing } = await adminClient
      .from('profiles')
      .select('id')
      .eq('username', cleanUsername)
      .neq('id', userId)
      .maybeSingle()

    if (existing) {
      return respond({ error: 'That username is already taken.' }, 409)
    }

    const { error: updateError } = await adminClient
      .from('profiles')
      .update({ username: cleanUsername })
      .eq('id', userId)

    if (updateError) {
      return respond({ error: 'Could not update username.' }, 400)
    }

    return respond({ success: true, username: cleanUsername })
  } catch {
    return respond({ error: 'An unexpected error occurred.' }, 500)
  }
})