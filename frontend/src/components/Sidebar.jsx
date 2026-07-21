import React from 'react';

const NAV_ITEMS = [
  { id: 'health', label: 'Health report', icon: '◈' },
  { id: 'graph', label: 'Dependency graph', icon: '◎' },
  { id: 'docs', label: 'API docs', icon: '▤' },
  { id: 'chat', label: 'Ask the codebase', icon: '◇' },
];

export default function Sidebar({ activeView, onSelectView, hasAnalysis, framework, fileCount }) {
  return (
    <nav className="sidebar" aria-label="Primary">
      <div className="sidebar-header">Codebase X-Ray</div>

      {NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          className={`sidebar-item${activeView === item.id ? ' active' : ''}`}
          onClick={() => onSelectView(item.id)}
          disabled={!hasAnalysis}
          aria-current={activeView === item.id ? 'page' : undefined}
        >
          <span aria-hidden="true">{item.icon}</span>
          {item.label}
        </button>
      ))}

      <div className="sidebar-footer">
        {hasAnalysis ? (
          <>
            <div>{framework}</div>
            <div>{fileCount} files scanned</div>
          </>
        ) : (
          <div>No codebase loaded</div>
        )}
      </div>
    </nav>
  );
}
