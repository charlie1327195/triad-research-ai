import React, { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const AGENT_META = {
  researcher: { label: 'Researcher', desc: 'Gathering raw findings' },
  analyst: { label: 'Analyst', desc: 'Structuring the insights' },
  critic: { label: 'Critic', desc: 'Stress-testing the analysis' },
  writer: { label: 'Writer', desc: 'Drafting the final report' },
}

export default function OutputViewport({ agentKey, content, status }) {
  const scrollRef = useRef(null)
  const meta = AGENT_META[agentKey]

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [content])

  if (!agentKey) {
    return (
      <div className="viewport viewport-empty">
        <div className="viewport-empty-glyph">◌</div>
        <p>Enter a topic above and run the pipeline to see each agent's output here, live.</p>
      </div>
    )
  }

  return (
    <div className={`viewport agent-tint-${agentKey}`}>
      <div className="viewport-header">
        <span className="viewport-agent-label">{meta.label}</span>
        <span className="viewport-agent-desc">{meta.desc}</span>
        {status === 'running' && <span className="viewport-live-dot" />}
      </div>
      <div className="viewport-body" ref={scrollRef}>
        {agentKey === 'writer' ? (
          <div className="markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content || ''}</ReactMarkdown>
            {status === 'running' && <span className="type-cursor" />}
          </div>
        ) : (
          <div className="raw-body">
            {content}
            {status === 'running' && <span className="type-cursor" />}
          </div>
        )}
        {!content && status === 'running' && (
          <div className="viewport-thinking">
            <span className="dot" /><span className="dot" /><span className="dot" />
          </div>
        )}
      </div>
    </div>
  )
}
