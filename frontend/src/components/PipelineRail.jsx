import React from 'react'

const STAGES = [
  { key: 'researcher', label: 'Researcher', glyph: '01' },
  { key: 'analyst', label: 'Analyst', glyph: '02' },
  { key: 'critic', label: 'Critic', glyph: '03' },
  { key: 'writer', label: 'Writer', glyph: '04' },
]

function fmtMs(ms) {
  if (!ms) return ''
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export default function PipelineRail({ agentStatus, agentTimings, activeAgent }) {
  return (
    <div className="rail">
      {STAGES.map((stage, idx) => {
        const status = agentStatus[stage.key]
        const isActive = activeAgent === stage.key
        return (
          <React.Fragment key={stage.key}>
            <div className={`rail-node status-${status} ${isActive ? 'is-active' : ''}`}>
              <div className="rail-node-glyph">{stage.glyph}</div>
              <div className="rail-node-body">
                <span className="rail-node-label">{stage.label}</span>
                <span className="rail-node-meta">
                  {status === 'idle' && 'queued'}
                  {status === 'running' && 'processing…'}
                  {status === 'done' && fmtMs(agentTimings[stage.key])}
                </span>
              </div>
              <div className="rail-node-dot" />
            </div>
            {idx < STAGES.length - 1 && (
              <div className={`rail-connector ${status === 'done' ? 'is-filled' : ''}`}>
                <div className="rail-connector-fill" />
              </div>
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}
