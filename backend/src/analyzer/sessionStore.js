import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';

const sessions = new Map();
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const MAX_COMPRESSED_SESSION_BYTES = 8 * 1024 * 1024;
const SESSION_KEY_PREFIX = 'codebase-xray:session:';

export async function createSession(sessionId, data) {
  const session = { ...data, createdAt: Date.now() };
  const redis = getRedisConfig();
  if (!redis) {
    sessions.set(sessionId, session);
    return;
  }

  const compressed = await gzipAsync(Buffer.from(JSON.stringify(session)));
  const encoded = compressed.toString('base64');
  if (Buffer.byteLength(encoded) > MAX_COMPRESSED_SESSION_BYTES) {
    const error = new Error('Analysis session is too large to store. Try a smaller repository.');
    error.status = 413;
    throw error;
  }

  const key = `${SESSION_KEY_PREFIX}${sessionId}`;
  const url = redisUrl(redis.url, `set/${encodeURIComponent(key)}`);
  url.searchParams.set('EX', String(SESSION_TTL_SECONDS));
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redis.token}`,
      'Content-Type': 'application/octet-stream',
    },
    body: encoded,
  });
  await assertRedisSuccess(response);
}

export async function getSession(sessionId) {
  const redis = getRedisConfig();
  if (!redis) return sessions.get(sessionId) || null;

  const key = `${SESSION_KEY_PREFIX}${sessionId}`;
  const response = await fetch(redisUrl(redis.url, `get/${encodeURIComponent(key)}`), {
    headers: { Authorization: `Bearer ${redis.token}` },
  });
  const payload = await assertRedisSuccess(response);
  if (payload.result === null) return null;

  try {
    const compressed = Buffer.from(payload.result, 'base64');
    return JSON.parse((await gunzipAsync(compressed)).toString('utf8'));
  } catch {
    throw new Error('Stored analysis session could not be decoded.');
  }
}

export async function deleteSession(sessionId) {
  const redis = getRedisConfig();
  if (!redis) {
    sessions.delete(sessionId);
    return;
  }

  const key = `${SESSION_KEY_PREFIX}${sessionId}`;
  const response = await fetch(redisUrl(redis.url, `del/${encodeURIComponent(key)}`), {
    headers: { Authorization: `Bearer ${redis.token}` },
  });
  await assertRedisSuccess(response);
}

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) return { url, token };
  if (process.env.VERCEL) {
    const error = new Error('Session storage is not configured. Add the Upstash Redis REST URL and token to the backend deployment.');
    error.status = 503;
    throw error;
  }
  return null;
}

function redisUrl(baseUrl, command) {
  return new URL(command, `${baseUrl.replace(/\/+$/, '')}/`);
}

async function assertRedisSuccess(response) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Session storage returned an invalid response (${response.status}).`);
  }

  if (!response.ok || payload.error) {
    const error = new Error(`Session storage request failed (${response.status}).`);
    error.status = response.status === 413 ? 413 : 503;
    throw error;
  }
  return payload;
}
