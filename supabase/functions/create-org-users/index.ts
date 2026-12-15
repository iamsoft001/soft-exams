
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const DOMAIN = (
  Deno.env.get('USERNAME_DOMAIN') ?? 'students.softexams.invalid'
).replace(/^@+/, '').toLowerCase()

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

function randomNumber(min: number, max: number) {
  const value = crypto.getRandomValues(new Uint32Array(1))[0]
  return min + (value % (max - min + 1))
}

function tempPassword(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const values = crypto.getRandomValues(new Uint32Array(len))

  return Array.from(
    values,
    value => chars[value % chars.length]
  ).join('')
}

function slug(value: string) {
  return (
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20) || 'user'
  )
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405)
  }

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!url || !anonKey || !serviceKey || !DOMAIN) {
      console.error('Missing function environment configuration.')
      return json({ error: 'Server configuration error.' }, 500)
    }

    const authorization = req.headers.get('Authorization')

    if (!authorization) {
      return json({ error: 'Not signed in.' }, 401)
    }

    const caller = createClient(url, anonKey, {
      global: {
        headers: { Authorization: authorization },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const admin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    // Verify the person making this request.
    const { data: userData, error: userError } =
      await caller.auth.getUser()

    if (userError || !userData.user) {
      return json({ error: 'Not signed in.' }, 401)
    }

    // Only school administrators can create organisation users.
    const { data: me, error: profileError } = await admin
      .from('profiles')
      .select('role, organisation_id')
      .eq('id', userData.user.id)
      .single()

    if (
      profileError ||
      !me ||
      me.role !== 'school_admin' ||
      !me.organisation_id
    ) {
      return json({ error: 'Not allowed.' }, 403)
    }

    const body = await req.json()
    const role = body.role
    const class_id = body.class_id
    const people = body.people

    if (!['student', 'teacher'].includes(role)) {
      return json({ error: 'Invalid account role.' }, 400)
    }

    if (
      !Array.isArray(people) ||
      people.length < 1 ||
      people.length > 200
    ) {
      return json({ error: 'Submit between 1 and 200 people.' }, 400)
    }

    // Make sure the selected class belongs to this school.
    if (class_id) {
      const { data: schoolClass, error: classError } = await admin
        .from('classes')
        .select('id')
        .eq('id', class_id)
        .eq('organisation_id', me.organisation_id)
        .maybeSingle()

      if (classError || !schoolClass) {
        return json({ error: 'Class not found in your school.' }, 404)
      }
    }

    const created: unknown[] = []
    const failed: unknown[] = []

    for (const person of people) {
      const name = String(person?.full_name ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120)

      if (name.length < 2) {
        failed.push({
          full_name: name,
          reason: 'A valid full name is required.',
        })
        continue
      }

      const base = slug(name)
      const password = tempPassword()
      let completed = false
      let lastError: unknown = null

      // Try several unique usernames if an email already exists.
      for (let attempt = 0; attempt < 5 && !completed; attempt++) {
        const username = `${base}${randomNumber(100000, 999999)}`
        const email = `${username}@${DOMAIN}`

        const { data: newUser, error: createError } =
          await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: {
              full_name: name,
            },
          })

        if (createError || !newUser.user) {
          lastError = createError

          if (
            createError?.code === 'email_exists' ||
            createError?.message?.toLowerCase().includes('already registered')
          ) {
            continue
          }

          break
        }

        const id = newUser.user.id

        try {
          // The auth trigger creates the initial profile.
          // Update it with the school role and school-issued username.
          const { data: updatedProfile, error: updateError } =
            await admin
              .from('profiles')
              .update({
                full_name: name,
                role,
                organisation_id: me.organisation_id,
                username,
              })
              .eq('id', id)
              .select('id')
              .maybeSingle()

          if (updateError || !updatedProfile) {
            throw new Error('Profile setup failed.')
          }

          const { error: memberError } = await admin
            .from('organisation_members')
            .insert({
              organisation_id: me.organisation_id,
              user_id: id,
              member_role: role,
            })

          if (memberError) {
            throw new Error('School membership setup failed.')
          }

          if (class_id) {
            const { error: classMemberError } = await admin
              .from('class_members')
              .insert({
                class_id,
                user_id: id,
                is_teacher: role === 'teacher',
              })

            if (classMemberError) {
              throw new Error('Class membership setup failed.')
            }
          }

          const { error: auditError } = await admin
            .from('audit_logs')
            .insert({
              actor_id: userData.user.id,
              action: 'create_user',
              entity: 'profile',
              entity_id: id,
              detail: { role, username },
            })

          if (auditError) {
            throw new Error('Audit logging failed.')
          }

          created.push({
            full_name: name,
            username,
            password,
          })

          completed = true
        } catch (setupError) {
          console.error('Account setup failed:', setupError)

          // Attempt to remove an incomplete account.
          const { error: cleanupError } =
            await admin.auth.admin.deleteUser(id)

          if (cleanupError) {
            console.error('Incomplete account cleanup failed:', cleanupError)
          }

          lastError = setupError
          break
        }
      }

      if (!completed) {
        failed.push({
          full_name: name,
          reason: 'Account could not be completed. Please try again.',
        })
      }
    }

    return json({ created, failed })
  } catch (error) {
    console.error('School account creation failed:', error)
    return json({ error: 'Server error. Please try again.' }, 500)
  }
})
