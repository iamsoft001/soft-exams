import { useEffect, useState } from 'react'
import AppShell from '../../components/AppShell'
import { supabase } from '../../lib/supabase'

export default function Overview() {
  const [o, setO] = useState(null)
  const [org, setOrg] = useState(null)
  useEffect(() => {
    supabase.rpc('school_overview').then(({ data }) => setO(data))
    supabase.from('organisations').select('name, address, phone').single().then(({ data }) => setOrg(data))
  }, [])
  const items = [['Students', 'students'], ['Teachers', 'teachers'], ['Classes', 'classes'], ['Examinations', 'exams']]
  return (
    <AppShell title={org?.name || 'School portal'}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([l, k]) => (
          <div key={k} className="card !p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">{l}</div>
            <div className="mt-1 text-2xl font-bold text-navy">{o ? o[k] : '…'}</div>
          </div>
        ))}
      </div>
      {org && <p className="mt-4 text-sm text-slate-600">{[org.address, org.phone].filter(Boolean).join(' · ')}</p>}
    </AppShell>
  )
}
