import React, { useState, useCallback } from 'react';
import Sidebar from './components/Sidebar.jsx';
import HealthPanel from './components/HealthPanel.jsx';
import GraphView from './components/GraphView.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import DocsPanel from './components/DocsPanel.jsx';
import LandingPage from './components/LandingPage.jsx';
import { uploadCodebase, analyzeRepository } from './api.js';
import {
  createJsonReport,
  createMarkdownReport,
  downloadReport,
  reportBaseName,
} from './reportExport.js';

export default function App() {
  const [showScanner, setShowScanner] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [activeView, setActiveView] = useState('health');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [githubToken, setGitHubToken] = useState('');
  const [selectedFinding, setSelectedFinding] = useState(null);
  const [generatedFixes, setGeneratedFixes] = useState([]);
  const [exportOpen, setExportOpen] = useState(false);

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    if (!file.name.endsWith('.zip')) {
      setError('Please upload a .zip archive of your codebase.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await uploadCodebase(file);
      setSessionId(result.sessionId);
      setAnalysis(result);
      setActiveView('health');
      setSelectedFinding(null);
      setGeneratedFixes([]);
      setExportOpen(false);
      setShowScanner(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRepository = useCallback(async () => {
    const url = repoUrl.trim();
    if (!url) return;

    const token = githubToken.trim();
    setLoading(true);
    setError(null);
    try {
      const result = await analyzeRepository(url, token);
      setSessionId(result.sessionId);
      setAnalysis(result);
      setActiveView('health');
      setSelectedFinding(null);
      setGeneratedFixes([]);
      setExportOpen(false);
      setShowScanner(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setGitHubToken('');
      setLoading(false);
    }
  }, [repoUrl, githubToken]);

  function handleExport(format) {
    if (!analysis) return;
    const baseName = reportBaseName(analysis);
    if (format === 'markdown') {
      downloadReport(
        createMarkdownReport(analysis, generatedFixes),
        `${baseName}.md`,
        'text/markdown;charset=utf-8'
      );
    } else {
      downloadReport(
        createJsonReport(analysis, generatedFixes),
        `${baseName}.json`,
        'application/json;charset=utf-8'
      );
    }
    setExportOpen(false);
  }

  if (!showScanner) {
    return (
      <LandingPage
        repoUrl={repoUrl}
        onRepoUrlChange={setRepoUrl}
        githubToken={githubToken}
        onGitHubTokenChange={setGitHubToken}
        onScanRepository={handleRepository}
        onOpenScanner={() => setShowScanner(true)}
        loading={loading}
        error={error}
      />
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        hasAnalysis={!!analysis}
        framework={analysis?.report.overview.framework}
        fileCount={analysis?.fileCount}
        repoUrl={repoUrl}
        onRepoUrlChange={setRepoUrl}
        githubToken={githubToken}
        onGitHubTokenChange={setGitHubToken}
        onScanRepository={handleRepository}
        loading={loading}
        error={error}
      />

      <div className="main-column">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            Codebase X-Ray
          </div>
          <div className="topbar-actions">
            <button className="topbar-overview-button" onClick={() => setShowScanner(false)}>
              Overview
            </button>
            {analysis && (
              <>
                <div className="export-dropdown">
                  <button
                    className="export-trigger"
                    aria-haspopup="menu"
                    aria-expanded={exportOpen}
                    onClick={() => setExportOpen((open) => !open)}
                  >
                    Export Report <span aria-hidden="true">⌄</span>
                  </button>
                  {exportOpen && (
                    <div className="export-menu" role="menu">
                      <button role="menuitem" onClick={() => handleExport('markdown')}>
                        Download Markdown (.md)
                      </button>
                      <button role="menuitem" onClick={() => handleExport('json')}>
                        Download Raw JSON (.json)
                      </button>
                    </div>
                  )}
                </div>
                <label className="file-input-label" style={{ fontSize: 12, padding: '6px 14px' }}>
                  <span className="topbar-scan-long">Scan another codebase</span>
                  <span className="topbar-scan-short">Scan ZIP</span>
                  <input
                    type="file"
                    accept=".zip"
                    onChange={(e) => handleFile(e.target.files?.[0])}
                    style={{ display: 'none' }}
                  />
                </label>
              </>
            )}
          </div>
        </header>

        <div className="content-area">
          {!analysis ? (
            <div
              className={`upload-zone${dragging ? ' dragging' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <div className={`dropbox${loading ? ' scan-sweep' : ''}`}>
                <h2>{loading ? 'Scanning codebase…' : 'Drop a codebase to X-ray it'}</h2>
                <p>
                  {loading
                    ? 'Detecting language, mapping routes, and checking for security and performance issues.'
                    : 'Upload a .zip of your project. Works with Express, FastAPI, Django, Rails, and Spring backends.'}
                </p>
                {!loading && (
                  <>
                    <label className="file-input-label">
                      Choose .zip file
                      <input
                        type="file"
                        accept=".zip"
                        onChange={(e) => handleFile(e.target.files?.[0])}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {activeView === 'health' && <HealthPanel analysis={analysis} />}
              {activeView === 'graph' && (
                <GraphView
                  graph={analysis.graph}
                  findings={analysis.security.findings}
                  onThreatSelect={setSelectedFinding}
                />
              )}
              {activeView === 'docs' && <DocsPanel sessionId={sessionId} />}
              {activeView === 'chat' && <ChatPanel sessionId={sessionId} />}
            </>
          )}
        </div>
      </div>
      {selectedFinding && (
        <ChatPanel
          sessionId={sessionId}
          selectedFinding={selectedFinding}
          onClose={() => setSelectedFinding(null)}
          onPatchGenerated={(finding, patch) => {
            setGeneratedFixes((previous) => [
              ...previous.filter((fix) =>
                fix.file !== finding.file ||
                fix.line !== finding.line ||
                fix.rule !== finding.rule
              ),
              { file: finding.file, line: finding.line, rule: finding.rule, patch },
            ]);
          }}
        />
      )}
    </div>
  );
}
