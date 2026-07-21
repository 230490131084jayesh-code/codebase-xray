import Anthropic from '@anthropic-ai/sdk';

const clients = new Map(); // purpose -> Anthropic instance

/**
 * Lazily instantiates an Anthropic client for a given purpose ('docs' or 'chat').
 *
 * Key resolution order per purpose:
 *   1. A purpose-specific key   (ANTHROPIC_API_KEY_DOCS / ANTHROPIC_API_KEY_CHAT)
 *   2. The shared fallback key  (ANTHROPIC_API_KEY)
 *
 * This means a single ANTHROPIC_API_KEY still works exactly as before if you
 * don't need separate keys — you only need to set the purpose-specific vars
 * if you actually want docs generation and chat billed/rate-limited
 * separately (e.g. two different Anthropic accounts or API keys).
 */
export function getAnthropicClient(purpose = 'default') {
  const envVarName = purposeEnvVar(purpose);
  const apiKey = process.env[envVarName] || process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error(
      `No API key configured for "${purpose}". Set ${envVarName} or the shared ANTHROPIC_API_KEY in backend/.env.`
    );
  }

  const cacheKey = `${purpose}:${apiKey}`;
  if (!clients.has(cacheKey)) {
    clients.set(cacheKey, new Anthropic({ apiKey }));
  }
  return clients.get(cacheKey);
}

function purposeEnvVar(purpose) {
  const map = {
    docs: 'ANTHROPIC_API_KEY_DOCS',
    chat: 'ANTHROPIC_API_KEY_CHAT',
  };
  return map[purpose] || 'ANTHROPIC_API_KEY';
}
