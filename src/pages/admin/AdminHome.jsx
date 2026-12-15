import { Link } from 'react-router-dom'
import AppShell from '../../components/AppShell'

const items = [
  ['/admin/users', 'Users', 'Search accounts, change roles, reset passwords'],
  ['/admin/schools', 'Schools', 'View schools, suspend or reinstate'],
  ['/admin/exams', 'Examinations', 'Create platform exams, build them, release results'],
  ['/admin/deletions', 'Deletion centre', 'Manage school exams, student attempts and personal practice'],
  ['/admin/jamb', 'JAMB courses', 'Courses, combinations and approval'],
  ['/admin/syllabus', 'Syllabus and subjects', 'WAEC, NECO and JAMB syllabus versions'],
  ['/admin/questions', 'Question bank', 'Add, import and approve questions'],
  ['/admin/marking', 'Marking', 'Theory and essay marking queue'],
  ['/admin/reports', 'Reports', 'Exam results, exports and pass rates'],
  ['/admin/analytics', 'Analytics', 'Usage and performance across the platform'],
  ['/admin/audit', 'Audit logs', 'Who did what, and when'],
  ['/admin/health', 'Database health', 'Sizes, overdue attempts, data checks']
]
export default function AdminHome() {
  return (
    <AppShell title="Administrator dashboard">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([to, t, d]) => (
          <Link key={to} to={to} className="card transition hover:ring-royal"><div className="font-semibold text-navy">{t}</div><div className="mt-1 text-sm text-slate-600">{d}</div></Link>
        ))}
      </div>
    </AppShell>
  )
}
