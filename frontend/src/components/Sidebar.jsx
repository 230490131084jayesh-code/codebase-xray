import React from 'react';

const NAV_ITEMS = [
  { id: 'health', label: 'Health report', icon: '◈' },
  { id: 'graph', label: 'Dependency graph', icon: '◎' },
  { id: 'docs', label: 'API docs', icon: '▤' },
  { id: 'chat', label: 'Ask the codebase', icon: '◇' },
];

export default function Sidebar({
  activeView,
  onSelectView,
  hasAnalysis,
  framework,
  fileCount,
  repoUrl,
  onRepoUrlChange,
  githubToken,
  onGitHubTokenChange,
  onScanRepository,
  loading,
  error,
}) {
  return (
    <nav className="sidebar" aria-label="Primary">
      <div className="sidebar-header">Codebase X-Ray</div>

      <form className="sidebar-repo-form" onSubmit={(event) => {
        event.preventDefault();
        onScanRepository();
      }}>
        <label htmlFor="sidebar-repo-url">Scan a public GitHub repo</label>
        <input
          id="sidebar-repo-url"
          type="url"
          value={repoUrl}
          onChange={(event) => onRepoUrlChange(event.target.value)}
          placeholder="https://github.com/owner/repo"
          disabled={loading}
        />
        <details className="repo-token-details">
          <summary>Private repo? Add GitHub Token</summary>
          <input
            type="password"
            value={githubToken}
            onChange={(event) => onGitHubTokenChange(event.target.value)}
            placeholder="ghp_… or github_pat_…"
            autoComplete="off"
            spellCheck="false"
            aria-label="Temporary GitHub personal access token"
            disabled={loading}
          />
          <span>Sent for this scan only; never saved by the app. Use read-only repository access.</span>
        </details>
        <button type="submit" disabled={loading || !repoUrl.trim()}>
          {loading ? 'Scanning…' : 'Scan GitHub Repo'}
        </button>
        {error && <div className="upload-error sidebar-repo-error" role="alert">{error}</div>}
      </form>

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
