import { Link, NavLink } from 'react-router-dom'
import Logo from './Logo'
import { useAuth } from '../auth/AuthContext'

const studentNav = [
  ['/dashboard', 'Dashboard', true],
  ['/dashboard/subjects', 'My subjects'],
  ['/dashboard/practice', 'Practice'],
  ['/dashboard/jamb', 'JAMB course'],
  ['/dashboard/jamb-institutions', 'Institution Finder'],
  ['/dashboard/jamb-preferences', 'My Preferred Courses'],
  ['/dashboard/syllabus', 'Syllabus'],
  ['/dashboard/history', 'History'],
]

const schoolNav = [
  ['/school', 'Overview', true], ['/school/classes', 'Classes'], ['/school/students', 'Students'],
  ['/school/teachers', 'Teachers'], ['/school/exams', 'Examinations'], ['/school/questions', 'Questions'], ['/school/marking', 'Marking'], ['/school/reports', 'Reports']
]

const adminNav = [['/admin', 'Home', true], ['/admin/email-campaign', 'Email campaign'], ['/admin/users', 'Users'], ['/admin/schools', 'Schools'], ['/admin/exams', 'Exams'], ['/admin/jamb', 'JAMB courses'], ['/admin/syllabus', 'Syllabus'], ['/admin/questions', 'Questions'], ['/admin/marking', 'Marking'], ['/admin/reports', 'Reports'], ['/admin/analytics', 'Analytics'], ['/admin/audit', 'Audit'], ['/admin/health', 'Health']]
const teacherNav = [['/teacher', 'Overview', true], ['/teacher/exams', 'Exams'], ['/teacher/questions', 'Questions'], ['/teacher/marking', 'Marking'], ['/teacher/reports', 'Reports']]

export default function AppShell({ title, children }) {
  const { profile, signOut } = useAuth()
 const baseNav = profile?.role === 'student' ? studentNav
  : profile?.role === 'school_admin' ? schoolNav
  : profile?.role === 'super_admin' ? adminNav
  : profile?.role === 'teacher' ? teacherNav
  : []

const nav = [...baseNav, ['/account', 'My Account']]
  return (
    <div className="min-h-screen">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/"><Logo light /></Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline text-white/80">{profile?.full_name}</span>
            <button onClick={signOut} className="btn-gold !py-1.5">Log out</button>
          </div>
        </div>
        {nav.length > 0 && (
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
            {nav.map(([to, label, end]) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => `whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-royal text-white' : 'text-white/75 hover:bg-white/10'}`}>
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold text-navy">{title}</h1>
        {children}
      </main>
    </div>
  )
}
