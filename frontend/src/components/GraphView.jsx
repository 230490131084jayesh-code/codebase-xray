import React, { useMemo, useRef, useEffect } from 'react';
import ForceGraph2D from 'react-force-graph-2d';

const NODE_COLORS = {
  file: '#7aa2f7',
  route: '#5eead4',
  model: '#f5a623',
  'frontend-call': '#c792ea',
  'frontend-call-unmatched': '#f4574b',
};

export default function GraphView({ graph }) {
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
          nodeLabel={(n) => `${n.type}: ${n.label}`}
          nodeColor={(n) => NODE_COLORS[n.type] || '#8b98a5'}
          nodeRelSize={4}
          linkColor={() => 'rgba(139, 152, 165, 0.35)'}
          linkDirectionalArrowLength={3}
          linkDirectionalArrowRelPos={1}
          width={containerRef.current?.clientWidth || 800}
          height={containerRef.current?.clientHeight || 600}
          cooldownTicks={80}
        />
        <div className="graph-legend">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <span key={type}>
              <span className="legend-dot" style={{ background: color }} />
              {type.replace('-', ' ')}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
