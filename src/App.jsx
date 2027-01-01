import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import ProtectedRoute from './auth/ProtectedRoute'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
const RoleHome = lazy(() => import('./pages/RoleHome'))
const Dashboard = lazy(() => import('./pages/student/Dashboard'))
const EmailTest = lazy(() => import('./pages/student/EmailTest'))
const EmailCampaign = lazy(() => import('./pages/admin/EmailCampaign'))
const Subjects = lazy(() => import('./pages/student/Subjects'))
const History = lazy(() => import('./pages/student/History'))
const Profile = lazy(() => import('./pages/Profile'))
const RegisterSchool = lazy(() => import('./pages/RegisterSchool'))
const Overview = lazy(() => import('./pages/school/Overview'))
const Classes = lazy(() => import('./pages/school/Classes'))
const People = lazy(() => import('./pages/school/People'))
const Exams = lazy(() => import('./pages/school/Exams'))
const JambCourse = lazy(() => import('./pages/student/JambCourse'))
const JambInstitutions = lazy(() => import('./pages/student/JambInstitutions'))
const JambPreferences = lazy(() => import('./pages/student/JambPreferences'))
const JambAdmin = lazy(() => import('./pages/admin/JambAdmin'))
const SyllabusAdmin = lazy(() => import('./pages/admin/SyllabusAdmin'))
const Syllabus = lazy(() => import('./pages/student/Syllabus'))
const QuestionBank = lazy(() => import('./pages/bank/QuestionBank'))
const ExamStart = lazy(() => import('./pages/exam/ExamStart'))
const ExamRun = lazy(() => import('./pages/exam/ExamRun'))
const ExamResult = lazy(() => import('./pages/exam/ExamResult'))
const Practice = lazy(() => import('./pages/student/Practice'))
const Marking = lazy(() => import('./pages/staff/Marking'))
const Reports = lazy(() => import('./pages/reports/Reports'))
const Analytics = lazy(() => import('./pages/admin/Analytics'))
const AdminHome = lazy(() => import('./pages/admin/AdminHome'))
const Users = lazy(() => import('./pages/admin/Users'))
const Schools = lazy(() => import('./pages/admin/Schools'))
const AdminExams = lazy(() => import('./pages/admin/AdminExams'))
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'))
const Health = lazy(() => import('./pages/admin/Health'))
const Deletions = lazy(() => import('./pages/admin/Deletions'))

const guard = (roles, kind) => (
  <ProtectedRoute roles={roles}><RoleHome kind={kind} /></ProtectedRoute>
)

export default function App() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-slate-500">Loading…</div>}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/account" element={
  <ProtectedRoute roles={['student', 'teacher', 'school_admin', 'super_admin']}>
    <Profile />
  </ProtectedRoute>
} />
<Route path="/admin/deletions" element={
  <ProtectedRoute roles={['super_admin']}>
    <Deletions />
  </ProtectedRoute>
} />
      <Route path="/dashboard" element={<ProtectedRoute roles={['student']}><Dashboard /></ProtectedRoute>} />
      <Route path="/dashboard/email-test" element={<ProtectedRoute roles={['student']}><EmailTest /></ProtectedRoute>} />
      <Route path="/dashboard/subjects" element={<ProtectedRoute roles={['student']}><Subjects /></ProtectedRoute>} />
      <Route path="/dashboard/jamb" element={<ProtectedRoute roles={['student']}><JambCourse /></ProtectedRoute>} />
      <Route path="/dashboard/jamb-institutions" element={<ProtectedRoute roles={['student']}><JambInstitutions /></ProtectedRoute>} />
      <Route path="/dashboard/jamb-preferences" element={<ProtectedRoute roles={['student']}><JambPreferences /></ProtectedRoute>} />
      <Route path="/dashboard/syllabus" element={<ProtectedRoute roles={['student']}><Syllabus /></ProtectedRoute>} />
      <Route path="/dashboard/history" element={<ProtectedRoute roles={['student']}><History /></ProtectedRoute>} />
      <Route path="/dashboard/profile" element={<ProtectedRoute roles={['student']}><Profile /></ProtectedRoute>} />
      <Route path="/register-school" element={<RegisterSchool />} />
      <Route path="/school" element={<ProtectedRoute roles={['school_admin']}><Overview /></ProtectedRoute>} />
      <Route path="/school/classes" element={<ProtectedRoute roles={['school_admin']}><Classes /></ProtectedRoute>} />
      <Route path="/school/students" element={<ProtectedRoute roles={['school_admin']}><People role="student" title="Students" /></ProtectedRoute>} />
      <Route path="/school/teachers" element={<ProtectedRoute roles={['school_admin']}><People role="teacher" title="Teachers" /></ProtectedRoute>} />
      <Route path="/school/exams" element={<ProtectedRoute roles={['school_admin']}><Exams /></ProtectedRoute>} />
      <Route path="/teacher" element={guard(['teacher'], 'teacher')} />
      <Route path="/admin" element={<ProtectedRoute roles={['super_admin']}><AdminHome /></ProtectedRoute>} />
      <Route path="/admin/email-campaign" element={<ProtectedRoute roles={['super_admin']}><EmailCampaign /></ProtectedRoute>} />
      <Route path="/admin/syllabus" element={<ProtectedRoute roles={['super_admin']}><SyllabusAdmin /></ProtectedRoute>} />
      <Route path="/admin/jamb" element={<ProtectedRoute roles={['super_admin']}><JambAdmin /></ProtectedRoute>} />
      <Route path="/admin/questions" element={<ProtectedRoute roles={['super_admin']}><QuestionBank /></ProtectedRoute>} />
      <Route path="/school/questions" element={<ProtectedRoute roles={['school_admin']}><QuestionBank /></ProtectedRoute>} />
      <Route path="/teacher/questions" element={<ProtectedRoute roles={['teacher']}><QuestionBank /></ProtectedRoute>} />
      <Route path="/dashboard/practice" element={<ProtectedRoute roles={['student']}><Practice /></ProtectedRoute>} />
      <Route path="/exam/:examId/start" element={<ProtectedRoute roles={['student']}><ExamStart /></ProtectedRoute>} />
      <Route path="/exam/run/:attemptId" element={<ProtectedRoute roles={['student']}><ExamRun /></ProtectedRoute>} />
      <Route path="/exam/result/:attemptId" element={<ProtectedRoute roles={['student']}><ExamResult /></ProtectedRoute>} />
      <Route path="/school/marking" element={<ProtectedRoute roles={['school_admin']}><Marking /></ProtectedRoute>} />
      <Route path="/teacher/marking" element={<ProtectedRoute roles={['teacher']}><Marking /></ProtectedRoute>} />
      <Route path="/teacher/exams" element={<ProtectedRoute roles={['teacher']}><Exams /></ProtectedRoute>} />
      <Route path="/admin/marking" element={<ProtectedRoute roles={['super_admin']}><Marking /></ProtectedRoute>} />
      <Route path="/school/reports" element={<ProtectedRoute roles={['school_admin']}><Reports /></ProtectedRoute>} />
      <Route path="/teacher/reports" element={<ProtectedRoute roles={['teacher']}><Reports /></ProtectedRoute>} />
      <Route path="/admin/reports" element={<ProtectedRoute roles={['super_admin']}><Reports /></ProtectedRoute>} />
      <Route path="/admin/analytics" element={<ProtectedRoute roles={['super_admin']}><Analytics /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute roles={['super_admin']}><Users /></ProtectedRoute>} />
      <Route path="/admin/schools" element={<ProtectedRoute roles={['super_admin']}><Schools /></ProtectedRoute>} />
      <Route path="/admin/exams" element={<ProtectedRoute roles={['super_admin']}><AdminExams /></ProtectedRoute>} />
      <Route path="/admin/audit" element={<ProtectedRoute roles={['super_admin']}><AuditLogs /></ProtectedRoute>} />
      <Route path="/admin/health" element={<ProtectedRoute roles={['super_admin']}><Health /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  )
}
