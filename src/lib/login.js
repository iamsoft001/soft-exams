// Pure helper (no Supabase import) so it can be unit-tested.
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {}
export const USERNAME_DOMAIN = env.VITE_USERNAME_DOMAIN || 'students.softexams.invalid'

// Accepts either an email or a school-issued username
export const toLoginEmail = (v, domain = USERNAME_DOMAIN) => {
  const t = String(v).trim()
  return t.includes('@') ? t : `${t.toLowerCase()}@${domain}`
}
