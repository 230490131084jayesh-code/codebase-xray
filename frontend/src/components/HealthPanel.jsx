import React from 'react';

export default function HealthPanel({ analysis }) {
  const { report } = analysis;
  const scoreClass = report.healthScore >= 80 ? 'good' : report.healthScore >= 50 ? 'warn' : 'critical';

  return (
    <div>
      <div className="card-grid">
        <div className="stat-card">
          <div className="stat-label">Health score</div>
          <div className={`stat-value ${scoreClass}`}>{report.healthScore}<span style={{ fontSize: 14, color: 'var(--text-dim)' }}>/100</span></div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Framework</div>
          <div className="stat-value" style={{ fontSize: 18 }}>{report.overview.framework}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Routes detected</div>
          <div className="stat-value">{report.overview.routeCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Models detected</div>
          <div className="stat-value">{report.overview.modelCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Security findings</div>
          <div className={`stat-value ${report.security.high > 0 ? 'critical' : report.security.medium > 0 ? 'warn' : 'good'}`}>
            {report.security.total}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Performance findings</div>
          <div className={`stat-value ${report.performance.high > 0 ? 'critical' : report.performance.medium > 0 ? 'warn' : 'good'}`}>
            {report.performance.total}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Unused files</div>
          <div className="stat-value">{report.deadCode.orphanFileCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">API calls unmatched</div>
          <div className="stat-value">{report.apiMapping.unmatchedFrontendCount}</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 className="section-title">Language breakdown</h3>
        {report.overview.languageBreakdown.map((l) => (
          <div key={l.language} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 13 }}>
            <span>{l.language}</span>
            <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{l.percent}% · {l.files} files</span>
          </div>
        ))}
      </div>

      <div className="card">
        <h3 className="section-title">Top issues</h3>
        {report.topIssues.length === 0 && (
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No significant issues detected. Clean scan.</p>
        )}
        {report.topIssues.map((issue, i) => (
          <div className="issue-row" key={i}>
            <span className={`badge ${issue.severity}`}>{issue.severity}</span>
            <div>
              <div>{issue.message}</div>
              {issue.file && (
                <div className="issue-meta">{issue.file}{issue.line ? `:${issue.line}` : ''} · {issue.category}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
