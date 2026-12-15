import { Link } from 'react-router-dom'
import Logo from '../components/Logo'
import { useAuth, homeFor } from '../auth/AuthContext'

const bodies = [
  ['JAMB', 'UTME practice with course-based subject selection.'],
  ['WAEC', 'Objective and theory practice by subject, topic and year.'],
  ['NECO', 'Independent NECO syllabus, past-question practice and simulations.']
]

export default function Landing() {
  const { session, profile } = useAuth()
  const copyrightYear = Math.max(2027, new Date().getFullYear())

  return (
    <div>
      <header className="bg-navy">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Logo light />
          <div className="flex gap-2">
            {session && profile
              ? <Link to={homeFor(profile.role)} className="btn-gold">My dashboard</Link>
              : <>
                  <Link to="/login" className="btn text-white hover:bg-white/10">Log in</Link>
                  <Link to="/register" className="btn-gold">Get started</Link>
                </>}
          </div>
        </nav>
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 text-center">
          <h1 className="text-4xl font-extrabold text-white sm:text-5xl">Prepare. Practise. <span className="text-gold">Excel.</span></h1>
          <p className="mx-auto mt-4 max-w-2xl text-white/80">
            A computer-based testing platform for Nigerian students, schools and examination centres.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/register" className="btn-gold px-6 py-3">Create student account</Link>
            <Link to="/login" className="btn bg-white/10 px-6 py-3 text-white hover:bg-white/20">I already have an account</Link>
          </div>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:grid-cols-3">
        {bodies.map(([n, d]) => (
          <div key={n} className="card">
            <div className="text-xl font-bold text-royal">{n}</div>
            <p className="mt-2 text-sm text-slate-600">{d}</p>
          </div>
        ))}
      </section>
      <footer className="border-t bg-white py-6 text-center text-xs text-slate-500">
        Copyright © {copyrightYear} Soft Exams. All rights reserved.
      </footer>
    </div>
  )
}
