import { memo, useState, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Check, Copy } from 'lucide-react'
import type { Source } from '@shared/types'
import { useT } from '@/i18n'
import { copyText } from '@/lib/format'

function CodeBlock({ children }: { children?: ReactNode }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = (e: React.MouseEvent<HTMLButtonElement>) => {
    const text = e.currentTarget.parentElement?.querySelector('code')?.innerText ?? ''
    void copyText(text).then((ok) => {
      setCopied(ok)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <div className="group relative">
      <pre>{children}</pre>
      <button
        onClick={copy}
        title={t(copied ? 'chat.copied' : 'chat.copy')}
        aria-label={t(copied ? 'chat.copied' : 'chat.copy')}
        className="absolute top-2 right-2 rounded-md border border-line bg-raised p-1.5 text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-fg cursor-pointer"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  )
}

/** Turns citation markers like [1] into links we can render as small source chips. */
function linkCitations(text: string, sources?: Source[]): string {
  if (!sources?.length) return text
  const known = new Set(sources.map((s) => s.n))
  return text.replace(/\[(\d{1,2})\](?!\()/g, (m, n) => (known.has(Number(n)) ? `[${n}](#src-${n})` : m))
}

export const Markdown = memo(function Markdown({
  text,
  sources,
  onCite
}: {
  text: string
  sources?: Source[]
  onCite?(n: number): void
}) {
  const components: Components = {
    pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
    p: ({ children }) => <p dir="auto">{children}</p>,
    li: ({ children }) => <li dir="auto">{children}</li>,
    h1: ({ children }) => <h1 dir="auto">{children}</h1>,
    h2: ({ children }) => <h2 dir="auto">{children}</h2>,
    h3: ({ children }) => <h3 dir="auto">{children}</h3>,
    blockquote: ({ children }) => <blockquote dir="auto">{children}</blockquote>,
    td: ({ children }) => <td dir="auto">{children}</td>,
    th: ({ children }) => <th dir="auto">{children}</th>,
    // Never load a picture named in a reply: a hostile document could make the model write an
    // address that reports back to someone. Show its description instead.
    img: ({ alt }) => (alt ? <span className="text-muted">[{alt}]</span> : null),
    a: ({ href, children }) => {
      if (href?.startsWith('#src-')) {
        const n = Number(href.slice(5))
        return (
          <button
            onClick={() => onCite?.(n)}
            className="mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-accent-soft px-1 align-[1px] text-[11px] font-semibold text-accent hover:bg-accent/25 cursor-pointer"
          >
            {children}
          </button>
        )
      }
      // Links are shown but never opened inside the app.
      return <span className="text-accent underline underline-offset-2" title={href}>{children}</span>
    }
  }
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: true }]]} components={components}>
        {linkCitations(text, sources)}
      </ReactMarkdown>
    </div>
  )
})
