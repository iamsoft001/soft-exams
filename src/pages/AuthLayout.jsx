import { Link } from 'react-router-dom'
import Logo from '../components/Logo'

export default function AuthLayout({ title, children }) {
  return (
    <div className="grid min-h-screen place-items-center bg-mist px-4">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex justify-center text-xl"><Logo /></Link>
        <div className="card">
          <h1 className="mb-4 text-xl font-bold text-navy">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}
