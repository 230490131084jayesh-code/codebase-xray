import React, { useState, useRef, useEffect } from 'react';
import { fetchSourceLine, sendChatMessage } from '../api.js';

export default function ChatPanel({ sessionId, selectedFinding = null, onClose, onPatchGenerated }) {
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "I've scanned the codebase. Ask me about routes, models, security findings, or how the frontend and backend connect." },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sourceLine, setSourceLine] = useState('');
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState(null);
  const [patchText, setPatchText] = useState('');
  const [patchLoading, setPatchLoading] = useState(false);
  const [patchError, setPatchError] = useState(null);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!selectedFinding) return;

    let active = true;
    setSourceLine('');
    setSourceError(null);
    setPatchText('');
    setPatchError(null);
    setCopied(false);
    setSourceLoading(true);

    fetchSourceLine(sessionId, selectedFinding.file, selectedFinding.line)
      .then((result) => {
        if (active) setSourceLine(result.source);
      })
      .catch((err) => {
        if (active) setSourceError(err.message);
      })
      .finally(() => {
        if (active) setSourceLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId, selectedFinding?.file, selectedFinding?.line, selectedFinding?.rule]);

  async function handleGeneratePatch() {
    if (!selectedFinding || patchLoading) return;
    setPatchLoading(true);
    setPatchError(null);
    setPatchText('');
    setCopied(false);

    const vulnerableLine = sourceLine || selectedFinding.snippet || '';
    const prompt = [
      'Generate a minimal, safe, copy-pasteable unified diff to fix this security finding.',
      'Use the exact file path and inspect its source context. Return only the unified diff, without markdown fences or explanation.',
      `Finding: ${selectedFinding.rule} (${selectedFinding.severity})`,
      `File: ${selectedFinding.file}`,
      `Line: ${selectedFinding.line}`,
      `Analyzer note: ${selectedFinding.message}`,
      'Exact source line:',
      '```',
      vulnerableLine,
      '```',
    ].join('\n');

    try {
      const { reply } = await sendChatMessage(sessionId, prompt, []);
      const patch = stripPatchFence(reply);
      setPatchText(patch);
      onPatchGenerated?.(selectedFinding, patch);
    } catch (err) {
      setPatchError(err.message);
    } finally {
      setPatchLoading(false);
    }
  }

  function stripPatchFence(text) {
    return text
      .trim()
      .replace(/^```(?:diff|patch)?\s*\r?\n/i, '')
      .replace(/\r?\n```$/, '');
  }

  async function handleCopyPatch() {
    try {
      await navigator.clipboard.writeText(patchText);
      setCopied(true);
      setPatchError(null);
    } catch (err) {
      setPatchError(`Could not copy patch: ${err.message}`);
    }
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;

    const nextMessages = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const history = nextMessages
        .slice(1) // drop the initial assistant greeting
        .slice(-8) // keep a bounded window
        .map((m) => ({ role: m.role, content: m.content }));

      const { reply } = await sendChatMessage(sessionId, text, history.slice(0, -1));
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (selectedFinding) {
    return (
      <aside className="threat-drawer" aria-labelledby="threat-drawer-title">
        <div className="threat-drawer-header">
          <div>
            <div className={`threat-severity ${selectedFinding.severity}`}>
              {selectedFinding.severityLabel || selectedFinding.severity}
            </div>
            <h2 id="threat-drawer-title">Security finding</h2>
          </div>
          <button className="threat-drawer-close" onClick={onClose} aria-label="Close finding inspector">×</button>
        </div>
        <p className="threat-finding-message">{selectedFinding.message}</p>
        <div className="threat-source-location">{selectedFinding.file}:{selectedFinding.line}</div>
        <h3>Vulnerable source line</h3>
        {sourceLoading && <div className="threat-status">Loading exact source line…</div>}
        {sourceError && <div className="upload-error" role="alert">{sourceError}</div>}
        <pre className="threat-code"><code>{sourceLine || selectedFinding.snippet || 'Source line unavailable.'}</code></pre>
        <button
          className="threat-fix-button"
          onClick={handleGeneratePatch}
          disabled={patchLoading || sourceLoading}
        >
          {patchLoading ? 'Generating patch…' : 'Generate AI patch'}
        </button>
        {patchError && <div className="upload-error" role="alert">{patchError}</div>}
        {patchText && (
          <div className="threat-patch-section">
            <div className="threat-patch-heading">
              <h3>Suggested patch</h3>
              <button onClick={handleCopyPatch}>{copied ? 'Copied' : 'Copy patch'}</button>
            </div>
            <pre className="threat-code threat-patch"><code>{patchText}</code></pre>
          </div>
        )}
      </aside>
    );
  }

  return (
    <div className="chat-panel">
      <h3 className="section-title">Ask the codebase</h3>
      <div className="chat-messages" ref={scrollRef}>
        {messages.map((m, i) => (
          <div key={i} className={`chat-message ${m.role}`}>{m.content}</div>
        ))}
        {loading && <div className="chat-message assistant">Thinking…</div>}
      </div>
      {error && <div className="upload-error" style={{ marginBottom: 8 }}>{error}</div>}
      <div className="chat-input-row">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="e.g. Which routes have no auth middleware?"
          disabled={loading}
          aria-label="Ask a question about your codebase"
        />
        <button onClick={handleSend} disabled={loading || !input.trim()}>Send</button>
      </div>
    </div>
  );
}
