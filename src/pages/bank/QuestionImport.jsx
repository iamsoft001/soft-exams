import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { parseCsv, downloadCsv } from '../../lib/api'

const FIELDS = [['body', 'Exam body'], ['subject', 'Subject'], ['topic', 'Topic'], ['subtopic', 'Subtopic'], ['year', 'Year'], ['qtype', 'Type'], ['text', 'Question text'],
  ['option_a', 'Option A'], ['option_b', 'Option B'], ['option_c', 'Option C'], ['option_d', 'Option D'], ['option_e', 'Option E'], ['option_f', 'Option F'],
  ['correct', 'Correct answer'], ['explanation', 'Explanation'], ['difficulty', 'Difficulty'], ['marks', 'Marks'], ['source_kind', 'Source kind'], ['source_info', 'Source info'], ['status', 'Status (platform admins)']]
const ALIAS = { text: ['question', 'questiontext'], correct: ['answer', 'correctanswer', 'correctoption'], year: ['examyear'], qtype: ['type', 'questiontype'], body: ['exambody', 'exam'], subject: ['subjectname'] }
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')
const CHUNK = 300

async function readFile(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.json')) {
    const data = JSON.parse(await file.text())
    return (Array.isArray(data) ? data : data.questions || []).map(o => {
      const r = { ...o }
      if (Array.isArray(o.options)) o.options.forEach((t, i) => { r[`option_${String.fromCharCode(97 + i)}`] = t })
      return r
    })
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer())
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })
  }
  return parseCsv(await file.text())
}

export default function QuestionImport({ isSuper, onDone }) {
  const [file, setFile] = useState(null)
  const [rows, setRows] = useState([])
  const [map, setMap] = useState({})
  const [defs, setDefs] = useState({ body: 'WAEC', source_kind: isSuper ? 'original_practice' : 'admin_created', source_info: '' })
  const [result, setResult] = useState(null)
  const [stage, setStage] = useState('file')
  const [msg, setMsg] = useState(null)
  const headers = rows[0] ? Object.keys(rows[0]) : []

  const load = async (e) => {
    const f = e.target.files[0]; if (!f) return
    setMsg(null); setResult(null)
    try {
      const data = await readFile(f)
      if (!data.length) return setMsg('No rows found in that file.')
      if (data.length > 5000) return setMsg('Please import at most 5,000 rows at a time.')
      const hs = Object.keys(data[0]); const m = {}
      FIELDS.forEach(([k]) => { m[k] = hs.find(h => norm(h) === norm(k) || (ALIAS[k] || []).includes(norm(h))) || '' })
      setFile(f); setRows(data); setMap(m); setStage('map')
    } catch { setMsg('Could not read that file. Use CSV, XLSX or JSON.') }
  }

  
const build = () => rows.map(r => {
  const g = (k) => (map[k] ? String(r[map[k]] ?? '').trim() : '')

  // Preserve the original A–F positions.
 const options = ['a', 'b', 'c', 'd', 'e', 'f']
  .map(letter => g(`option_${letter}`))

while (options.length && !options[options.length - 1]) {
  options.pop()
}

  return {
    body: (g('body') || defs.body).toUpperCase(),
    subject: g('subject'),
    topic: g('topic'),
    subtopic: g('subtopic'),
    year: g('year'),
    qtype: (g('qtype') || 'objective').toLowerCase(),
    text: g('text'),
    options,
    correct: g('correct').toUpperCase(),
    explanation: g('explanation'),
    difficulty: g('difficulty'),
    marks: g('marks') || '1',
    source_kind: g('source_kind') || defs.source_kind,
    source_info: g('source_info') || defs.source_info,
    status: g('status').toLowerCase()
  }
})

  const run = async (dry) => {
    setMsg(null); setStage('working')
    const all = build(); const importId = crypto.randomUUID()
    const total = { imported: 0, duplicates: 0, errors: [] }
    for (let i = 0; i < all.length; i += CHUNK) {
      const { data, error } = await supabase.rpc('import_questions', {
        p_rows: all.slice(i, i + CHUNK),
        p_meta: { import_id: importId, filename: file.name, offset: i, dry_run: dry, total_rows: all.length, body: defs.body }
      })
      if (error) { setMsg(error.message); setStage('map'); return }
      total.imported += data.imported; total.duplicates += data.duplicates; total.errors.push(...data.errors)
    }
    setResult({ ...total, dry }); setStage(dry ? 'preview' : 'done')
  }
  const errorReport = () => downloadCsv('import-errors.csv', [['Row', 'Problem'], ...result.errors.map(e => [e.row, e.message])])

  return (
    <div className="card space-y-4">
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      {stage === 'file' && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Upload a CSV, XLSX or JSON file. Objective rows use option columns and a correct-answer letter. Imported questions are never marked as official unless you set the source kind to verified past question (platform administrators only).</p>
          <input type="file" accept=".csv,.xlsx,.xls,.json" onChange={load} className="text-sm" />
        </div>
      )}
      {stage === 'map' && (
        <>
          <div className="text-sm text-slate-600">{rows.length} rows in {file.name}. Match your columns to the fields below.</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">Default exam body</label><select className="input" value={defs.body} onChange={e => setDefs({ ...defs, body: e.target.value })}><option>JAMB</option><option>WAEC</option><option>NECO</option></select></div>
            <div><label className="label">Default source kind</label><select className="input" value={defs.source_kind} onChange={e => setDefs({ ...defs, source_kind: e.target.value })}>
              {isSuper && <option value="verified_past">Verified past question</option>}<option value="original_practice">Original practice question</option><option value="admin_created">Administrator-created</option></select></div>
            <div><label className="label">Default source info</label><input className="input" value={defs.source_info} onChange={e => setDefs({ ...defs, source_info: e.target.value })} /></div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {FIELDS.map(([k, label]) => (
              <div key={k}><label className="label">{label}</label>
                <select className="input" value={map[k] || ''} onChange={e => setMap({ ...map, [k]: e.target.value })}>
                  <option value="">(not mapped)</option>{headers.map(h => <option key={h}>{h}</option>)}</select></div>
            ))}
          </div>
          <button className="btn-primary" disabled={!map.text} onClick={() => run(true)}>Validate (nothing is saved yet)</button>
        </>
      )}
      {stage === 'working' && <p className="text-sm text-slate-600">Working…</p>}
      {(stage === 'preview' || stage === 'done') && result && (
        <>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded bg-green-50 p-3"><div className="text-2xl font-bold text-green-700">{result.imported}</div><div className="text-xs">{result.dry ? 'ready to import' : 'imported'}</div></div>
            <div className="rounded bg-amber-50 p-3"><div className="text-2xl font-bold text-amber-700">{result.duplicates}</div><div className="text-xs">duplicates skipped</div></div>
            <div className="rounded bg-red-50 p-3"><div className="text-2xl font-bold text-red-700">{result.errors.length}</div><div className="text-xs">rows with errors</div></div>
          </div>
          {result.errors.slice(0, 10).map((e, i) => <div key={i} className="text-xs text-red-600">Row {e.row}: {e.message}</div>)}
          <div className="flex flex-wrap gap-2">
            {result.errors.length > 0 && <button className="btn-ghost" onClick={errorReport}>Download error report</button>}
            {stage === 'preview' && <>
              <button className="btn-primary" disabled={result.imported === 0} onClick={() => run(false)}>Confirm import of {result.imported} questions</button>
              <button className="btn-ghost" onClick={() => setStage('map')}>Back to mapping</button></>}
            {stage === 'done' && <button className="btn-primary" onClick={onDone}>Finish</button>}
          </div>
        </>
      )}
    </div>
  )
}
