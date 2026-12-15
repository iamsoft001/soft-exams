export default function Logo({ light = false }) {
  return (
    <span className="inline-flex items-center gap-2 font-extrabold tracking-tight">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold text-navy">S</span>
      <span className={light ? 'text-white' : 'text-navy'}>SOFT EXAMS</span>
    </span>
  )
}
