import React, { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import PipelineRail from './components/PipelineRail.jsx'
import OutputViewport from './components/OutputViewport.jsx'
import HistorySidebar from './components/HistorySidebar.jsx'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const AGENT_ORDER = ['researcher', 'analyst', 'critic', 'writer']

const emptyOutputs = () => ({ researcher: '', analyst: '', critic: '', writer: '' })
const emptyStatus = () => ({ researcher: 'idle', analyst: 'idle', critic: 'idle', writer: 'idle' })
const emptyTimings = () => ({ researcher: 0, analyst: 0, critic: 0, writer: 0 })

export default function App() {
  const [topic, setTopic] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const [agentOutputs, setAgentOutputs] = useState(emptyOutputs())
  const [agentStatus, setAgentStatus] = useState(emptyStatus())
  const [agentTimings, setAgentTimings] = useState(emptyTimings())
  const [activeViewTab, setActiveViewTab] = useState(null)
  const [error, setError] = useState(null)
  const [history, setHistory] = useState([])
  const [activeHistoryId, setActiveHistoryId] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const abortRef = useRef(null)

  const resetState = () => {
    setAgentOutputs(emptyOutputs())
    setAgentStatus(emptyStatus())
    setAgentTimings(emptyTimings())
    setActiveViewTab(null)
    setError(null)
    setActiveHistoryId(null)
  }

  const runPipeline = useCallback(async (e) => {
    e.preventDefault()
    if (!topic.trim() || isRunning) return

    resetState()
    setIsRunning(true)

    const controller = new AbortController()
    abortRef.current = controller
    const runTopic = topic.trim()

    try {
      const response = await fetch(`${API_URL}/api/research/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: runTopic }),
        signal: controller.signal,
      })

      if (!response.ok || !response.body) {
        throw new Error(`Server error: ${response.status}`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const finalOutputs = emptyOutputs()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        buffer = buffer.replace(/\r\n/g, '\n')

        const events = buffer.split('\n\n')
        buffer = events.pop()

        for (const rawEvent of events) {
          if (!rawEvent.trim()) continue
          const lines = rawEvent.split('\n')
          let eventName = 'message'
          let dataStr = ''

          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            if (line.startsWith('data:')) dataStr += line.slice(5).trim()
          }

          if (!dataStr) continue
          let payload
          try {
            payload = JSON.parse(dataStr)
          } catch {
            continue
          }

          if (eventName === 'agent_event') {
            const { agent, type, content, elapsed_ms } = payload
            if (type === 'start') {
              setAgentStatus((prev) => ({ ...prev, [agent]: 'running' }))
              setActiveViewTab(agent)
            } else if (type === 'delta') {
              finalOutputs[agent] += content
              setAgentOutputs((prev) => ({ ...prev, [agent]: prev[agent] + content }))
            } else if (type === 'end') {
              setAgentStatus((prev) => ({ ...prev, [agent]: 'done' }))
              setAgentTimings((prev) => ({ ...prev, [agent]: elapsed_ms || 0 }))
            }
          } else if (eventName === 'pipeline_error') {
            setError(payload.error || 'Something went wrong during the pipeline run.')
          } else if (eventName === 'pipeline_complete') {
            const id = `${Date.now()}`
            setHistory((prev) => [
              {
                id,
                topic: runTopic,
                timestamp: new Date().toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' }),
                outputs: { ...finalOutputs },
              },
              ...prev,
            ])
            setActiveHistoryId(id)
          }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to connect to the research pipeline.')
      }
    } finally {
      setIsRunning(false)
    }
  }, [topic, isRunning])

  const stopPipeline = () => {
    abortRef.current?.abort()
    setIsRunning(false)
  }

  const startNew = () => {
    setTopic('')
    resetState()
    setSidebarOpen(false)
  }

  const selectHistoryItem = (id) => {
    const item = history.find((h) => h.id === id)
    if (!item) return
    setAgentOutputs(item.outputs)
    setAgentStatus({ researcher: 'done', analyst: 'done', critic: 'done', writer: 'done' })
    setActiveHistoryId(id)
    setActiveViewTab('writer')
    setTopic(item.topic)
    setSidebarOpen(false)
  }

  const downloadReport = () => {
    const finalText = agentOutputs.writer
    if (!finalText) return
    const blob = new Blob([finalText], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const safeName = topic.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'report'
    a.href = url
    a.download = `triad-report-${safeName}.md`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const hasAnyOutput = AGENT_ORDER.some((k) => agentOutputs[k])
  const pipelineDone = AGENT_ORDER.every((k) => agentStatus[k] === 'done')

  return (
    <div className="app">
      <HistorySidebar
        history={history}
        activeId={activeHistoryId}
        onSelect={selectHistoryItem}
        onNew={startNew}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}

      <div className="app-main">
        <header className="app-header">
          <button className="icon-btn history-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open history">
            ☰
          </button>
          <div className="app-header-text">
            <h1>TRIAD <span className="accent">Research AI</span></h1>
            <p className="subtitle">Researcher → Analyst → Critic → Writer — a self-checking research pipeline</p>
          </div>
        </header>

        <form className="topic-form" onSubmit={runPipeline}>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter a research topic, e.g. 'Impact of AI agents on software engineering'"
            disabled={isRunning}
          />
          {!isRunning ? (
            <button type="submit" disabled={!topic.trim()}>Run Pipeline</button>
          ) : (
            <button type="button" className="stop-btn" onClick={stopPipeline}>Stop</button>
          )}
        </form>

        <AnimatePresence>
          {error && (
            <motion.div
              className="error-banner"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              ⚠ {error}
            </motion.div>
          )}
        </AnimatePresence>

        {hasAnyOutput && (
          <>
            <PipelineRail agentStatus={agentStatus} agentTimings={agentTimings} activeAgent={isRunning ? activeViewTab : null} />

            <div className="view-tabs">
              {AGENT_ORDER.map((key) => (
                <button
                  key={key}
                  className={`view-tab ${activeViewTab === key ? 'is-active' : ''} status-${agentStatus[key]}`}
                  onClick={() => setActiveViewTab(key)}
                  disabled={agentStatus[key] === 'idle'}
                >
                  {key.charAt(0).toUpperCase() + key.slice(1)}
                  {agentStatus[key] === 'running' && <span className="tab-pulse" />}
                </button>
              ))}
              {pipelineDone && agentOutputs.writer && (
                <button className="export-btn" onClick={downloadReport}>
                  ⬇ Export report
                </button>
              )}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeViewTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <OutputViewport
                  agentKey={activeViewTab}
                  content={activeViewTab ? agentOutputs[activeViewTab] : ''}
                  status={activeViewTab ? agentStatus[activeViewTab] : 'idle'}
                />
              </motion.div>
            </AnimatePresence>
          </>
        )}

        {!hasAnyOutput && (
          <OutputViewport agentKey={null} content="" status="idle" />
        )}
      </div>
    </div>
  )
}
