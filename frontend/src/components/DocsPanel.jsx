import React, { useState } from 'react';
import { generateDocs } from '../api.js';

export default function DocsPanel({ sessionId }) {
  const [docs, setDocs] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const result = await generateDocs(sessionId, true);
      setDocs(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 className="section-title" style={{ margin: 0 }}>API documentation</h3>
        <button
          onClick={handleGenerate}
          disabled={loading}
          style={{
            background: 'var(--accent-scan)', color: '#06201d', border: 'none',
            borderRadius: 6, padding: '8px 16px', fontWeight: 600, fontSize: 13,
          }}
        >
          {loading ? 'Generating…' : docs ? 'Regenerate docs' : 'Generate docs'}
        </button>
      </div>

      {error && <div className="upload-error" style={{ marginBottom: 12 }}>{error}</div>}

      {!docs && !loading && (
        <div className="card">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Generate markdown API documentation from the detected routes. Uses Claude to write
            plain-English descriptions when an API key is configured on the backend.
          </p>
        </div>
      )}

      {docs && (
        <div className="card docs-markdown">
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font-body)', margin: 0 }}>
            {docs.markdown}
          </pre>
        </div>
      )}
    </div>
  );
}
