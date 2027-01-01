import React, { useMemo, useRef, useEffect, useState, useCallback } from 'react';
import ForceGraph2D from 'react-force-graph-2d';

const NODE_COLORS = {
  file: '#7aa2f7',
  route: '#5eead4',
  model: '#f5a623',
  'frontend-call': '#c792ea',
  'frontend-call-unmatched': '#f4574b',
};

const THREAT_COLORS = {
  high: { fill: '#451f27', stroke: '#ef4444' },
  medium: { fill: '#493c1b', stroke: '#facc15' },
  low: { fill: '#172c4a', stroke: '#3b82f6' },
  safe: { fill: '#222a32', stroke: '#64748b' },
};

const THREAT_LEVEL_COLORS = {
  High: '#ef4444',
  Medium: '#facc15',
  Low: '#3b82f6',
  Safe: '#64748b',
};

export default function GraphView({ graph, findings = [], onThreatSelect }) {
  const containerRef = useRef(null);
  const fgRef = useRef(null);
  const [viewMode, setViewMode] = useState('architecture');
  const securityMode = viewMode === 'security';

  const graphData = useMemo(() => ({
    nodes: graph.nodes.map((n) => ({ ...n })),
    links: graph.edges.map((e) => ({ source: e.source, target: e.target, type: e.type })),
  }), [graph]);

  const priorityNodes = useMemo(() => graph.nodes
    .filter((node) => node.type === 'file' && node.threatCount > 0)
    .sort((a, b) =>
      threatRank(b.threatLevel) - threatRank(a.threatLevel) ||
      b.threatCount - a.threatCount ||
      a.id.localeCompare(b.id)
    )
    .slice(0, 5), [graph]);

  const inspectNode = useCallback((node) => {
    const nodeFindings = node.findings?.length
      ? node.findings
      : findings.filter((finding) =>
        finding.file?.replace(/\\/g, '/') === (node.sourceFile || node.id)
      );
    const finding = [...nodeFindings].sort((a, b) =>
      threatRank(b.severity) - threatRank(a.severity) || a.line - b.line
    )[0];
    if (finding) onThreatSelect?.(finding);
  }, [findings, onThreatSelect]);

  const drawGraphNode = useCallback((node, ctx, globalScale) => {
    drawNode(node, ctx, globalScale, securityMode);
  }, [securityMode]);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.d3Force('charge').strength(-120);
    }
  }, [graphData]);

  return (
    <div>
      <h3 className="section-title">Dependency &amp; API graph</h3>
      <div className="graph-mode-toolbar">
        <div>
          <strong>Explore your codebase</strong>
          <span>{securityMode ? 'Threats are mapped to their source files.' : 'Follow modules, routes, and dependencies.'}</span>
        </div>
        <div className="graph-mode-switch" role="group" aria-label="Graph view mode">
          <button
            type="button"
            className={!securityMode ? 'selected' : ''}
            aria-pressed={!securityMode}
            onClick={() => setViewMode('architecture')}
          >
            Architecture View
          </button>
          <button
            type="button"
            className={securityMode ? 'selected security-selected' : ''}
            aria-pressed={securityMode}
            onClick={() => setViewMode('security')}
          >
            Security Threat View
          </button>
        </div>
      </div>
      <div className="graph-container scan-sweep" ref={containerRef}>
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          backgroundColor="#121820"
          nodeLabel={(n) => securityMode
            ? `${n.type}: ${n.label} · ${n.threatLevel} threat (${n.threatCount || 0} finding${n.threatCount === 1 ? '' : 's'})`
            : `${n.type}: ${n.label}`}
          nodeColor={(n) => NODE_COLORS[n.type] || '#8b98a5'}
          nodeCanvasObjectMode={() => 'replace'}
          nodeCanvasObject={drawGraphNode}
          onNodeClick={(node) => {
            if (securityMode && node.threatLevel !== 'safe') inspectNode(node);
          }}
          nodeRelSize={4}
          linkColor={() => 'rgba(139, 152, 165, 0.35)'}
          linkDirectionalArrowLength={3}
          linkDirectionalArrowRelPos={1}
          width={containerRef.current?.clientWidth || 800}
          height={containerRef.current?.clientHeight || 600}
          cooldownTicks={80}
        />
        <div className="graph-legend">
          {securityMode ? (
            <div className="graph-legend-group" aria-label="Threat levels">
              {Object.entries(THREAT_LEVEL_COLORS).map(([level, color]) => (
                <span key={level}>
                  <span className="legend-dot threat-legend-dot" style={{ background: color }} />
                  {level}
                </span>
              ))}
            </div>
          ) : (
            <div className="graph-legend-group">
              {Object.entries(NODE_COLORS).map(([type, color]) => (
                <span key={type}>
                  <span className="legend-dot" style={{ background: color }} />
                  {type.replace('-', ' ')}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {securityMode && (
        <section className="fix-priority-panel" aria-labelledby="fix-priority-title">
          <div className="fix-priority-heading">
            <div>
              <h4 id="fix-priority-title">Fix these first</h4>
              <p>Highest-severity files, prioritized by threat level.</p>
            </div>
            <span>TOP {priorityNodes.length}</span>
          </div>
          {priorityNodes.length ? (
            <ol>
              {priorityNodes.map((node) => {
                const color = THREAT_COLORS[node.threatLevel]?.stroke || THREAT_COLORS.safe.stroke;
                return (
                  <li key={node.id}>
                    <button onClick={() => inspectNode(node)}>
                      <span className="fix-priority-level" style={{ color }}>{node.threatLevel}</span>
                      <span className="fix-priority-file">{node.id}</span>
                      <span className="fix-priority-count">{node.threatCount}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="fix-priority-empty">No security findings to prioritize.</p>
          )}
        </section>
      )}
    </div>
  );
}

function drawNode(node, ctx, globalScale, securityMode) {
  const radius = 5;
  const threat = securityMode ? THREAT_COLORS[node.threatLevel] || THREAT_COLORS.safe : null;
  const color = threat?.stroke || NODE_COLORS[node.type] || '#8b98a5';

  ctx.beginPath();
  ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = threat?.fill || color;
  ctx.fill();
  ctx.lineWidth = threat ? 2 / globalScale : 1 / globalScale;
  ctx.strokeStyle = color;
  ctx.stroke();

  const fontSize = Math.max(3, 12 / globalScale);
  ctx.font = `${fontSize}px Sans-Serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  let labelX = node.x + radius + 3;
  if (securityMode && node.threatCount > 0) {
    const badgeText = String(node.threatCount);
    const badgeWidth = Math.max(fontSize, ctx.measureText(badgeText).width) + 6 / globalScale;
    const badgeHeight = fontSize + 4 / globalScale;
    const badgeX = labelX;
    const badgeY = node.y - badgeHeight / 2;

    ctx.fillStyle = color;
    ctx.fillRect(badgeX, badgeY, badgeWidth, badgeHeight);
    ctx.fillStyle = '#10151c';
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, badgeX + badgeWidth / 2, node.y);
    labelX += badgeWidth + 4 / globalScale;
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#d7e0ea';
  ctx.fillText(node.label, labelX, node.y);
}

function threatRank(level) {
  return { high: 3, medium: 2, low: 1, safe: 0 }[level] || 0;
}
