import React, { useState, useCallback } from 'react';
import Sidebar from './components/Sidebar.jsx';
import HealthPanel from './components/HealthPanel.jsx';
import GraphView from './components/GraphView.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import DocsPanel from './components/DocsPanel.jsx';
import { uploadCodebase, analyzeRepository } from './api.js';

export default function App() {
  const [analysis, setAnalysis] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [activeView, setActiveView] = useState('health');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [selectedFinding, setSelectedFinding] = useState(null);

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
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRepository = useCallback(async () => {
    const url = repoUrl.trim();
    if (!url) return;

    setLoading(true);
    setError(null);
    try {
      const result = await analyzeRepository(url);
      setSessionId(result.sessionId);
      setAnalysis(result);
      setActiveView('health');
      setSelectedFinding(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [repoUrl]);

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
          {analysis && (
            <label className="file-input-label" style={{ fontSize: 12, padding: '6px 14px' }}>
              Scan another codebase
              <input
                type="file"
                accept=".zip"
                onChange={(e) => handleFile(e.target.files?.[0])}
                style={{ display: 'none' }}
              />
            </label>
          )}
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
        />
      )}
    </div>
  );
}
