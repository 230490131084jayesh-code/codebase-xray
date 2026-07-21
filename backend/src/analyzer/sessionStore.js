/**
 * Minimal in-memory session store. Each analyzed codebase gets a
 * sessionId, under which we cache the extracted rootDir path, the file
 * list, and the full analysis result — so /chat and /docs can reuse it
 * without re-running the whole pipeline.
 *
 * NOTE: this is process-memory only (fine for a single-instance dev
 * deployment). Swap for Redis/SQLite if this needs to survive restarts
 * or run across multiple backend instances.
 */
const sessions = new Map();

export function createSession(sessionId, data) {
  sessions.set(sessionId, { ...data, createdAt: Date.now() });
}

export function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

export function deleteSession(sessionId) {
  sessions.delete(sessionId);
}
