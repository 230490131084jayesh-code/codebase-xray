const BASE = `${import.meta.env.VITE_API_BASE_URL || ''}/api`;

export async function uploadCodebase(file, onProgress) {
  const formData = new FormData();
  formData.append('codebase', file);

  const res = await fetch(`${BASE}/analyze`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(err?.error || `Upload failed (${res.status})`);
  }
  return res.json();
}

export async function analyzeRepository(repoUrl, githubToken = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (githubToken) {
    const isHttps = window.location.protocol === 'https:';
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    if (!isHttps && !isLoopback) {
      throw new Error('A GitHub token can only be sent over HTTPS (or local development).');
    }
    headers['X-GitHub-Token'] = githubToken;
  }

  const res = await fetch(`${BASE}/analyze`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ repoUrl }),
  });
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(err?.error || `Repository analysis failed (${res.status})`);
  }
  return res.json();
}

export async function fetchSession(sessionId) {
  const res = await fetch(`${BASE}/analyze/${sessionId}`);
  if (!res.ok) throw new Error('Failed to load session');
  return res.json();
}

export async function fetchSourceLine(sessionId, file, line) {
  const params = new URLSearchParams({ file, line: String(line) });
  const res = await fetch(`${BASE}/analyze/${sessionId}/source?${params}`);
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(err?.error || `Could not load source line (${res.status})`);
  }
  return res.json();
}

export async function sendChatMessage(sessionId, message, history) {
  const res = await fetch(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, message, history }),
  });
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(err?.error || `Chat request failed (${res.status})`);
  }
  return res.json();
}

export async function generateDocs(sessionId, useAI = true) {
  const res = await fetch(`${BASE}/docs/${sessionId}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ useAI }),
  });
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(err?.error || `Docs generation failed (${res.status})`);
  }
  return res.json();
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}