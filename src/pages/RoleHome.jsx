import AppShell from '../components/AppShell'
import { useAuth } from '../auth/AuthContext'

// Phase 1 placeholders: real content arrives in Phases 3, 4 and 10.
const copy = {
  student: ['Student dashboard', 'Examination selection, practice and results arrive in Phase 3.'],
  school_admin: ['School portal', 'Classes, students and school examinations arrive in Phase 4.'],
  teacher: ['Teacher portal', 'Assigned classes and marking arrive in Phases 4 and 8.'],
  super_admin: ['Administrator dashboard', 'Platform management arrives in Phase 10.']
}

export default function RoleHome({ kind }) {
  const { profile } = useAuth()
  const [title, text] = copy[kind]
  return (
    <AppShell title={title}>
      <div className="card">
        <p className="font-semibold text-navy">Welcome, {profile?.full_name}.</p>
        <p className="mt-1 text-sm text-slate-600">{text}</p>
      </div>
    </AppShell>
  )
}
