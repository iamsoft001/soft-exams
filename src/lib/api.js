import { supabase } from './supabase'
export { parseCsv, parseNames } from './csv'
export { USERNAME_DOMAIN, toLoginEmail } from './login'


export async function createOrgUsers({ role, class_id, people }) {
  const { data, error } = await supabase.functions.invoke('create-org-users', { body: { role, class_id, people } })
  if (error) throw new Error('Could not create accounts.')
  if (data?.error) throw new Error(data.error)
  return data
}

export function downloadCsv(filename, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = rows.map(r => r.map(esc).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = filename; a.click(); URL.revokeObjectURL(a.href)
}


export async function adminAction(action, user_id) {
  const { data, error } = await supabase.functions.invoke(
    'admin-user-actions',
    { body: { action, user_id } }
  )

  if (error) {
    let message = error.message || 'Unknown error'

    try {
      const response = error.context
      if (response?.clone) {
        const details = await response.clone().json()
        message = details.error || details.message || message
      }
    } catch {}

    throw new Error(`Admin action failed: ${message}`)
  }

  if (data?.error) throw new Error(data.error)

  return data
}