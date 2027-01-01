/**
 * Builds a unified node/edge graph combining:
 * - File-level dependency edges (imports)
 * - Route -> handler file edges
 * - Frontend call -> backend route edges (from ApiMappingEngine)
 *
 * Output shape is designed to be easy to render in a force-directed
 * graph on the frontend (GraphView.jsx):
 * { nodes: [{ id, label, type, threatLevel, threatCount, findings }], edges: [{ source, target, type }] }
 */
export class GraphBuilder {
  static build({ files, dependencyGraph, backendResult, frontendCalls, apiMapping, security = { findings: [] } }) {
    const nodes = new Map();
    const edges = [];
    const threatByFile = new Map();

    for (const finding of security.findings || []) {
      const file = normalizePath(finding.file);
      if (!file) continue;
      const current = threatByFile.get(file) || { threatLevel: 'safe', threatCount: 0, findings: [] };
      current.threatCount += 1;
      current.findings.push(finding);
      if (threatRank(finding.severity) > threatRank(current.threatLevel)) {
        current.threatLevel = finding.severity;
      }
      threatByFile.set(file, current);
    }

    const addNode = (id, label, type, filePath = null) => {
      if (!nodes.has(id)) {
        const sourceFile = normalizePath(filePath || (type === 'file' ? id : null));
        const threat = threatByFile.get(sourceFile) ||
          { threatLevel: 'safe', threatCount: 0, findings: [] };
        nodes.set(id, { id, label, type, ...(sourceFile ? { sourceFile } : {}), ...threat });
      }
    };

    // File nodes
    for (const f of files) {
      addNode(f.relPath, f.relPath.split('/').pop(), 'file');
    }

    // Dependency edges
    for (const e of dependencyGraph.edges) {
      edges.push({ source: e.from, target: e.to, type: 'imports' });
    }

    // Route nodes + edges to their file
    for (const route of backendResult.routes) {
      const routeId = `route:${route.method}:${route.path}`;
      addNode(routeId, `${route.method} ${route.path}`, 'route', route.file);
      addNode(route.file, route.file.split('/').pop(), 'file');
      edges.push({ source: routeId, target: route.file, type: 'defined-in' });
    }

    // Model nodes
    for (const model of backendResult.models) {
      const modelId = `model:${model.name}`;
      addNode(modelId, model.name, 'model', model.file);
      addNode(model.file, model.file.split('/').pop(), 'file');
      edges.push({ source: modelId, target: model.file, type: 'defined-in' });
    }

    // Frontend call nodes + matched edges to backend routes
    for (const { call, route } of apiMapping.matched) {
      const callId = `call:${call.file}:${call.line}`;
      const routeId = `route:${route.method}:${route.path}`;
      addNode(callId, `${call.method} ${call.path}`, 'frontend-call', call.file);
      edges.push({ source: callId, target: routeId, type: 'calls' });
    }

    // Unmatched frontend calls still get nodes (flagged in UI as orphaned calls)
    for (const call of apiMapping.unmatchedFrontendCalls) {
      const callId = `call:${call.file}:${call.line}`;
      addNode(callId, `${call.method} ${call.path}`, 'frontend-call-unmatched', call.file);
    }

    return {
      nodes: [...nodes.values()],
      edges,
    };
  }
}

function normalizePath(filePath) {
  return typeof filePath === 'string' ? filePath.replace(/\\/g, '/') : '';
}

function threatRank(level) {
  return { high: 3, medium: 2, low: 1, safe: 0 }[level] || 0;
}
