// Minimal CSV: first column = full name (header row optional)
export function parseNames(text) {
  return text.split(/\r?\n/).map(l => l.split(',')[0].replace(/^"|"$/g, '').trim())
    .filter(n => n && n.toLowerCase() !== 'full_name' && n.toLowerCase() !== 'name')
    .map(full_name => ({ full_name }))
}

// CSV parser with quoted-field support. Returns an array of objects keyed by the header row.
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { row.push(cur.trim()); cur = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); row = []; cur = '' }
    else cur += ch
  }
  row.push(cur.trim()); if (row.some(Boolean)) rows.push(row)
  const [head, ...body] = rows
  if (!head) return []
  const keys = head.map(h => h.toLowerCase())
  return body.map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])))
}
