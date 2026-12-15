import { useEffect, useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { supabase } from '../lib/supabase'

// Renders plain text with LaTeX maths: $inline$ and $$display$$. Everything else is escaped by React.
export default function RichText({ text = '' }) {
  const parts = text.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g)
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((p, i) => {
        const display = p.startsWith('$$') && p.endsWith('$$') && p.length > 4
        const inline = !display && p.startsWith('$') && p.endsWith('$') && p.length > 2
        if (!display && !inline) return <span key={i}>{p}</span>
        const expr = display ? p.slice(2, -2) : p.slice(1, -1)
        const html = katex.renderToString(expr, { throwOnError: false, displayMode: display })
        return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
      })}
    </span>
  )
}

export function QuestionImage({ path, className = 'max-h-64 rounded border' }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!path) return setUrl(null)
    supabase.storage.from('question-images').createSignedUrl(path, 3600).then(({ data }) => setUrl(data?.signedUrl || null))
  }, [path])
  return url ? <img src={url} alt="Question diagram" className={className} /> : null
}
