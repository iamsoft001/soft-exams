// Lightweight SVG line chart: points = [{ label, value }] with value 0-100 (or any scale via max)
export function LineChart({ points, max = 100, height = 140 }) {
  if (!points.length) return null
  const W = 320, H = height, pad = 24
  const x = (i) => pad + (points.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (points.length - 1))
  const y = (v) => H - pad - (Math.min(v, max) / max) * (H - 2 * pad)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Trend chart">
      {[0, 50, 100].map(t => <g key={t}><line x1={pad} x2={W - pad} y1={y((t / 100) * max)} y2={y((t / 100) * max)} stroke="#e2e8f0" />
        <text x={2} y={y((t / 100) * max) + 3} fontSize="9" fill="#64748b">{Math.round((t / 100) * max)}</text></g>)}
      <path d={d} fill="none" stroke="#1E4ED8" strokeWidth="2" />
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="3" fill="#D4A017"><title>{`${p.label}: ${p.value}`}</title></circle>)}
    </svg>
  )
}

export function BarRow({ label, value, max = 100, suffix = '%', warn = false }) {
  return (
    <div className="mt-2">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="font-medium">{value ?? '—'}{value != null && suffix}</span></div>
      <div className="mt-1 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${warn ? 'bg-gold' : 'bg-royal'}`} style={{ width: `${value ? Math.min(100, (100 * value) / max) : 0}%` }} /></div>
    </div>
  )
}
