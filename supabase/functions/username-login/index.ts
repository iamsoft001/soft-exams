
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405)
  }

  try {
    const { username } = await req.json()

    if (
      typeof username !== "string" ||
      !/^[a-zA-Z0-9._-]{3,40}$/.test(username.trim())
    ) {
      return json({ error: "Invalid username or password." }, 400)
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    const { data: profile, error } = await admin
      .from("profiles")
      .select("id")
      .eq("username", username.trim().toLowerCase())
      .maybeSingle()

    if (error || !profile) {
      return json({ error: "Invalid username or password." }, 401)
    }

    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(profile.id)

    const email = userData?.user?.email

    if (userError || !email) {
      return json({ error: "Invalid username or password." }, 401)
    }

    return json({ email })
  } catch {
    return json({ error: "Unable to process login request." }, 400)
  }
})
