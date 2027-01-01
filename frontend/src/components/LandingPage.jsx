import React, { useState } from 'react';

const CAPABILITIES = [
  {
    icon: '◉',
    title: 'Threat Surface Map',
    description: 'See High, Medium, and Low risks mapped to the files and routes they affect.',
    tone: 'red',
  },
  {
    icon: '⌁',
    title: 'AI Patch Generator',
    description: 'Turn a flagged issue into a focused, copy-pasteable patch suggestion.',
    tone: 'violet',
  },
  {
    icon: '⌘',
    title: 'Architecture Map',
    description: 'Explore modules and the real import relationships connecting them.',
    tone: 'teal',
  },
  {
    icon: '⇢',
    title: 'Execution Flow',
    description: 'Follow requests from entry point through handlers to data access.',
    tone: 'blue',
  },
  {
    icon: '↔',
    title: 'API Explorer',
    description: 'Find backend routes and see how frontend calls connect to them.',
    tone: 'amber',
  },
  {
    icon: '◎',
    title: 'Dependency Intelligence',
    description: 'Understand what your packages pull in and which files use them.',
    tone: 'blue',
  },
  {
    icon: '☷',
    title: 'Start Here',
    description: 'Get a useful reading order and identify the files that matter first.',
    tone: 'teal',
  },
  {
    icon: '✳',
    title: 'Ask Your Codebase',
    description: 'Ask questions and get grounded answers with file and line references.',
    tone: 'violet',
  },
];

const USE_CASES = [
  ['Joining a team', 'Get oriented before your first ticket.'],
  ['Open-source contributors', 'Find the right place to make a change.'],
  ['Debugging', 'Trace unfamiliar routes and dependencies.'],
  ['Recruiters', 'Understand a project’s architecture at a glance.'],
  ['Vibe-Coders & Indie Hackers', 'Audit AI-generated apps before launch.'],
  ['Security reviews', 'Surface exposed secrets and risky auth patterns.'],
];

const PREVIEW_NODES = [
  { id: 'main', label: 'app/main.py', layer: 'API routes', x: 210, y: 20, w: 180 },
  { id: 'login', label: 'api/routes/login.py', layer: 'API routes', x: 15, y: 112, w: 180 },
  { id: 'security', label: 'core/security.py', layer: 'Auth', x: 210, y: 112, w: 180 },
  { id: 'database', label: 'db.py', layer: 'Data layer', x: 405, y: 112, w: 180 },
  { id: 'user', label: 'models/user.py', layer: 'Data layer', x: 210, y: 218, w: 180 },
  { id: 'frontend', label: 'frontend/login.tsx', layer: 'Frontend', x: 15, y: 218, w: 180 },
];

const PREVIEW_LINKS = [
  ['main', 'login'],
  ['main', 'security'],
  ['main', 'database'],
  ['login', 'frontend'],
  ['security', 'user'],
  ['database', 'user'],
];

const LAYER_COLORS = {
  'Data layer': '#a5b4fc',
  'API routes': '#5eead4',
  Frontend: '#c4b5fd',
  Auth: '#fbbf24',
};

const RISKS = {
  login: { level: 'HIGH', label: 'auth bypass', color: '#fb5f5b' },
  security: { level: 'HIGH', label: 'exposed secret', color: '#fb5f5b' },
  database: { level: 'MEDIUM', label: 'broad DB access', color: '#f5ad45' },
  user: { level: 'LOW', label: 'missing validation', color: '#66a7ff' },
};

export default function LandingPage({
  repoUrl,
  onRepoUrlChange,
  githubToken,
  onGitHubTokenChange,
  onScanRepository,
  onOpenScanner,
  loading,
  error,
}) {
  const [previewMode, setPreviewMode] = useState('architecture');

  function submitRepository(event) {
    event.preventDefault();
    onScanRepository();
  }

  return (
    <div className="landing-page">
      <header className="landing-nav">
        <a className="landing-brand" href="#top" aria-label="Codebase X-Ray home">
          <span className="brand-mark" aria-hidden="true" />
          <span>Codebase <b>X-Ray</b></span>
        </a>
        <nav className="landing-nav-links" aria-label="Landing page">
          <a href="#capabilities">Capabilities</a>
          <a href="#built-for">Built for</a>
        </nav>
        <button className="landing-nav-cta" onClick={onOpenScanner}>Open workspace <span aria-hidden="true">↗</span></button>
      </header>

      <main id="top">
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <div className="landing-eyebrow"><span /> PRE-SHIP CODEBASE AUDITOR</div>
            <h1>Don’t just read the codebase. <em>Map its architecture and audit its security.</em></h1>
            <p className="landing-subheadline">
              Get a clear architecture map and a High / Medium / Low threat view.
              Surface exposed secrets, broken auth flows, and risky dependencies before you ship.
            </p>
            <form className="landing-scan-form" onSubmit={submitRepository}>
              <label htmlFor="landing-repo-url">Start with a GitHub repository</label>
              <div className="landing-scan-controls">
                <span aria-hidden="true" className="landing-github-mark">GH</span>
                <input
                  id="landing-repo-url"
                  type="url"
                  value={repoUrl}
                  onChange={(event) => onRepoUrlChange(event.target.value)}
                  placeholder="https://github.com/owner/repository"
                  disabled={loading}
                />
                <button type="submit" disabled={loading || !repoUrl.trim()}>
                  {loading ? 'Scanning…' : 'Scan repository'}
                  {!loading && <span aria-hidden="true">→</span>}
                </button>
              </div>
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
              {error && <div className="landing-error" role="alert">{error}</div>}
              <div className="landing-form-note">Public or private repositories · Static analysis · No code execution</div>
            </form>
            <button className="landing-text-link" onClick={onOpenScanner}>
              Or open the workspace to upload a ZIP <span aria-hidden="true">→</span>
            </button>
          </div>

          <PreviewWidget mode={previewMode} onModeChange={setPreviewMode} />
        </section>

        <section className="landing-proof-strip" aria-label="What Codebase X-Ray analyzes">
          <span>ARCHITECTURE</span><i />
          <span>ROUTES &amp; DATA</span><i />
          <span>SECURITY FINDINGS</span><i />
          <span>DEPENDENCIES</span>
        </section>

        <section className="landing-section" id="capabilities">
          <div className="landing-section-heading">
            <div>
              <div className="landing-eyebrow">ONE MAP. TWO KINDS OF CLARITY.</div>
              <h2>Understand the system.<br /><em>See what could break it.</em></h2>
            </div>
            <p>Architecture and security signals, connected to the files and routes that make them real.</p>
          </div>
          <div className="capability-grid">
            {CAPABILITIES.map((item, index) => (
              <article className={`capability-card capability-${item.tone}`} key={item.title}>
                <div className="capability-card-top">
                  <span className="capability-icon" aria-hidden="true">{item.icon}</span>
                  <span className="capability-index">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section built-for-section" id="built-for">
          <div className="landing-section-heading">
            <div>
              <div className="landing-eyebrow">MADE FOR THE MOMENT BEFORE THE NEXT STEP</div>
              <h2>Ship with a clearer picture.</h2>
            </div>
          </div>
          <div className="use-case-grid">
            {USE_CASES.map(([title, description]) => (
              <article className="use-case-card" key={title}>
                <span className="use-case-marker" aria-hidden="true">↗</span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-bottom-cta">
          <div>
            <div className="landing-eyebrow">YOUR NEXT REPO, WITH THE LIGHTS ON</div>
            <h2>Know what you’re shipping.</h2>
            <p>Map the architecture. Find the risks. Make the next move with confidence.</p>
          </div>
          <button onClick={onOpenScanner}>Open Codebase X-Ray <span aria-hidden="true">→</span></button>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Codebase X-Ray</span>
        <span>Architecture insight for the whole build.</span>
      </footer>
    </div>
  );
}

function PreviewWidget({ mode, onModeChange }) {
  const securityMode = mode === 'security';
  const nodeById = Object.fromEntries(PREVIEW_NODES.map((node) => [node.id, node]));

  return (
    <section className="preview-widget" aria-label="Interactive architecture preview">
      <div className="preview-widget-header">
        <div>
          <div className="preview-live"><span /> INTERACTIVE PREVIEW</div>
          <div className="preview-repo">fastapi / full-stack-fastapi-template</div>
        </div>
        <span className="preview-commit">72214c5</span>
      </div>
      <div className="preview-mode-row">
        <span>VIEW MODE</span>
        <div className="preview-mode-switch" role="group" aria-label="Preview mode">
          <button
            type="button"
            className={!securityMode ? 'selected' : ''}
            aria-pressed={!securityMode}
            onClick={() => onModeChange('architecture')}
          >
            Architecture
          </button>
          <button
            type="button"
            className={securityMode ? 'selected threat-selected' : ''}
            aria-pressed={securityMode}
            onClick={() => onModeChange('security')}
          >
            Security Threat
          </button>
        </div>
      </div>
      <div className={`preview-canvas${securityMode ? ' security-mode' : ''}`}>
        <div className="preview-canvas-label">{securityMode ? 'THREAT SURFACE · SAMPLE FINDINGS' : 'MODULE RELATIONSHIPS · IMPORT FLOW'}</div>
        <svg className="preview-graph" viewBox="0 0 600 300" role="img" aria-label={securityMode ? 'Sample security threats mapped onto source modules' : 'Sample code architecture and module relationships'}>
          {PREVIEW_LINKS.map(([from, to]) => {
            const source = nodeById[from];
            const target = nodeById[to];
            return (
              <line
                key={`${from}-${to}`}
                x1={source.x + source.w / 2}
                y1={source.y + 38}
                x2={target.x + target.w / 2}
                y2={target.y + 38}
                className="preview-edge"
              />
            );
          })}
          {PREVIEW_NODES.map((node) => {
            const risk = securityMode ? RISKS[node.id] : null;
            const color = risk?.color || LAYER_COLORS[node.layer];
            return (
              <g className={`preview-node${risk ? ` risk-${risk.level.toLowerCase()}` : ''}`} key={node.id}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height="42"
                  rx="8"
                  fill={risk ? `${color}14` : '#111a23'}
                  stroke={color}
                  strokeWidth={risk ? '1.6' : '1'}
                />
                <circle cx={node.x + 14} cy={node.y + 15} r="3" fill={color} />
                <text x={node.x + 24} y={node.y + 18} className="preview-node-label">{node.label}</text>
                <text x={node.x + 12} y={node.y + 34} className="preview-node-meta">{risk ? risk.label : node.layer}</text>
                {risk && (
                  <g className="preview-risk-badge">
                    <rect x={node.x + node.w - 54} y={node.y - 9} width="49" height="17" rx="8" fill={color} />
                    <text x={node.x + node.w - 29.5} y={node.y + 3} textAnchor="middle">{risk.level}</text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        <div className="preview-legend">
          {securityMode ? (
            <>
              <span><i className="risk-high-dot" /> High</span>
              <span><i className="risk-medium-dot" /> Medium</span>
              <span><i className="risk-low-dot" /> Low</span>
            </>
          ) : (
            Object.entries(LAYER_COLORS).map(([layer, color]) => (
              <span key={layer}><i style={{ background: color }} />{layer}</span>
            ))
          )}
        </div>
      </div>
      <div className="preview-widget-footer">
        <span><b>248</b> files mapped</span>
        <span><b>{securityMode ? '4' : '23'}</b> {securityMode ? 'sample risks' : 'API routes'}</span>
        <span className="preview-static-badge">{securityMode ? 'RISK VIEW' : 'ARCHITECTURE VIEW'}</span>
      </div>
    </section>
  );
}
