import React, { useMemo, useRef, useEffect } from 'react';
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

  const graphData = useMemo(() => ({
    nodes: graph.nodes.map((n) => ({ ...n })),
    links: graph.edges.map((e) => ({ source: e.source, target: e.target, type: e.type })),
  }), [graph]);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.d3Force('charge').strength(-120);
    }
  }, [graphData]);

  return (
    <div>
      <h3 className="section-title">Dependency &amp; API graph</h3>
      <div className="graph-container scan-sweep" ref={containerRef}>
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          backgroundColor="#121820"
          nodeLabel={(n) => `${n.type}: ${n.label} · ${n.threatLevel} threat (${n.threatCount || 0} finding${n.threatCount === 1 ? '' : 's'})`}
          nodeColor={(n) => NODE_COLORS[n.type] || '#8b98a5'}
          nodeCanvasObjectMode={() => 'replace'}
          nodeCanvasObject={drawNode}
          onNodeClick={(node) => {
            if (!['high', 'medium'].includes(node.threatLevel)) return;
            const sourceFile = node.sourceFile || (node.type === 'file' ? node.id : null);
            const finding = findings.find((item) =>
              item.file?.replace(/\\/g, '/') === sourceFile &&
              item.severity === node.threatLevel
            );
            if (finding) onThreatSelect?.(finding);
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
          <div className="graph-legend-group">
            {Object.entries(NODE_COLORS).map(([type, color]) => (
              <span key={type}>
                <span className="legend-dot" style={{ background: color }} />
                {type.replace('-', ' ')}
              </span>
            ))}
          </div>
          <div className="graph-legend-group" aria-label="Threat levels">
            {Object.entries(THREAT_LEVEL_COLORS).map(([level, color]) => (
              <span key={level}>
                <span className="legend-dot threat-legend-dot" style={{ background: color }} />
                {level}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function drawNode(node, ctx, globalScale) {
  const radius = 5;
  const threat = THREAT_COLORS[node.threatLevel];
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
  if (node.threatCount > 0) {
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
