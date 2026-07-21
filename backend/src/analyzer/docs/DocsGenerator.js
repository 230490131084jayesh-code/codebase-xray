import { getAnthropicClient } from '../../ai/anthropicClient.js';

/**
 * Produces markdown API documentation from the normalized backend
 * analysis. If an Anthropic API key is configured, uses Claude to
 * write human-readable descriptions per route; otherwise falls back
 * to a purely structural doc (still useful, just less narrative).
 */
export class DocsGenerator {
  static async generate(backendResult, { useAI = true } = {}) {
    const groups = groupByFile(backendResult.routes);
    let sections;

    const hasKey = !!(process.env.ANTHROPIC_API_KEY_DOCS || process.env.ANTHROPIC_API_KEY);
    if (useAI && hasKey) {
      sections = await Promise.all(
        Object.entries(groups).map(([file, routes]) => describeRouteGroupWithAI(file, routes))
      );
    } else {
      sections = Object.entries(groups).map(([file, routes]) => structuralSection(file, routes));
    }

    const markdown = [
      '# API Documentation',
      '',
      `_Generated automatically from ${backendResult.framework} route analysis._`,
      '',
      ...sections,
    ].join('\n');

    return { markdown, routeCount: backendResult.routes.length, fileCount: Object.keys(groups).length };
  }
}

function groupByFile(routes) {
  const groups = {};
  for (const r of routes) {
    groups[r.file] = groups[r.file] || [];
    groups[r.file].push(r);
  }
  return groups;
}

function structuralSection(file, routes) {
  const lines = [`## ${file}`, ''];
  for (const r of routes) {
    lines.push(`### \`${r.method} ${r.path}\``);
    lines.push(`- Handler: \`${r.handlerName}\``);
    if (r.middleware?.length) lines.push(`- Middleware: ${r.middleware.join(', ')}`);
    lines.push(`- Defined at line ${r.line}`);
    lines.push('');
  }
  return lines.join('\n');
}

async function describeRouteGroupWithAI(file, routes) {
  try {
    const client = getAnthropicClient('docs');
    const routeList = routes.map((r) => `${r.method} ${r.path} -> ${r.handlerName}`).join('\n');

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 800,
      messages: [
        {
          role: 'user',
          content: `You are writing API documentation. Given this list of routes from ${file}, write a concise markdown section: a "## ${file}" heading, then for each route a "### METHOD /path" subheading with a one-sentence plain-English description of its likely purpose (inferred from the path and handler name), and its handler name. Do not invent request/response schemas you can't know. Routes:\n${routeList}`,
        },
      ],
    });

    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    return text || structuralSection(file, routes);
  } catch (err) {
    console.error('[DocsGenerator] AI description failed, falling back to structural doc:', err.message);
    return structuralSection(file, routes);
  }
}
