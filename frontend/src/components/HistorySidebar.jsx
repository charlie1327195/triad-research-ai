import React from 'react'

export default function HistorySidebar({ history, activeId, onSelect, onNew, isOpen, onClose }) {
  return (
    <aside className={`history-sidebar ${isOpen ? 'is-open' : ''}`}>
      <div className="history-header">
        <span>History</span>
        <button className="history-close-btn" onClick={onClose} aria-label="Close history">✕</button>
      </div>
      <button className="history-new-btn" onClick={onNew}>+ New research</button>
      <div className="history-list">
        {history.length === 0 && (
          <p className="history-empty">Completed reports will appear here.</p>
        )}
        {history.map((item) => (
          <button
            key={item.id}
            className={`history-item ${activeId === item.id ? 'is-active' : ''}`}
            onClick={() => onSelect(item.id)}
          >
            <span className="history-item-topic">{item.topic}</span>
            <span className="history-item-time">{item.timestamp}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
