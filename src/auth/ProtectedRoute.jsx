import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, homeFor } from './AuthContext'

export default function ProtectedRoute({ roles, children }) {
  const { session, profile, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>
  if (!session) return <Navigate to="/login" state={{ from: loc }} replace />
  if (!profile) return <div className="p-10 text-center text-slate-500">Loading your profile…</div>
  // UI routing only. Real access control is enforced by RLS in the database.
  if (roles && !roles.includes(profile.role)) return <Navigate to={homeFor(profile.role)} replace />
  return children
}
