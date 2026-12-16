import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D, { ForceGraphMethods, NodeObject, LinkObject } from 'react-force-graph-2d';
import { Box, Chip, Stack, Typography } from '@mui/material';

export type GraphEntity = { id: string; name: string; entity_type: string; description: string | null };
export type GraphRelation = { id: string; from_entity_id: string; to_entity_id: string; relation_type: string; confidence: number | null };

type GraphNode = NodeObject & { id: string; name: string; entity_type: string; description: string | null; val: number };
type GraphLink = LinkObject & { relation_type: string; confidence: number | null };

const TYPE_COLORS: Record<string, string> = {
  person: '#e879f9',
  place: '#38bdf8',
  organization: '#fb923c',
  project: '#34d399',
  account: '#a3a3a3',
  event: '#f472b6',
  topic: '#facc15',
  trip: '#60a5fa',
  thing: '#9ca3af',
  test: '#6b7280',
};
const fallbackColor = '#94a3b8';

export const EntityLegend: React.FC<{ counts: Record<string, number> }> = ({ counts }) => (
  <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ rowGap: 1 }}>
    {Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([type, n]) => (
      <Chip
        key={type}
        size="small"
        label={`${type} (${n})`}
        sx={{ bgcolor: TYPE_COLORS[type] || fallbackColor, color: '#0f172a', fontWeight: 600 }}
      />
    ))}
  </Stack>
);

const GraphView: React.FC<{
  entities: GraphEntity[];
  relations: GraphRelation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  height?: number;
}> = ({ entities, relations, selectedId, onSelect, height = 560 }) => {
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [hoverId, setHoverId] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entriesList) => {
      for (const entry of entriesList) setWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const degree = useMemo(() => {
    const d = new Map<string, number>();
    relations.forEach((r) => {
      d.set(r.from_entity_id, (d.get(r.from_entity_id) || 0) + 1);
      d.set(r.to_entity_id, (d.get(r.to_entity_id) || 0) + 1);
    });
    return d;
  }, [relations]);

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = entities.map((e) => ({
      id: e.id,
      name: e.name,
      entity_type: e.entity_type,
      description: e.description,
      val: Math.max(1, degree.get(e.id) || 1),
    }));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const links: GraphLink[] = relations
      .filter((r) => nodeIds.has(r.from_entity_id) && nodeIds.has(r.to_entity_id))
      .map((r) => ({
        source: r.from_entity_id,
        target: r.to_entity_id,
        relation_type: r.relation_type,
        confidence: r.confidence,
      }));
    return { nodes, links };
  }, [entities, relations, degree]);

  const neighborIds = useMemo(() => {
    const focus = hoverId || selectedId;
    if (!focus) return null;
    const ids = new Set<string>([focus]);
    relations.forEach((r) => {
      if (r.from_entity_id === focus) ids.add(r.to_entity_id);
      if (r.to_entity_id === focus) ids.add(r.from_entity_id);
    });
    return ids;
  }, [hoverId, selectedId, relations]);

  const paintNode = useCallback(
    (node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const isDimmed = neighborIds ? !neighborIds.has(node.id) : false;
      const isFocused = node.id === selectedId || node.id === hoverId;
      const color = TYPE_COLORS[node.entity_type] || fallbackColor;
      const radius = 3.2 + Math.min(10, (node.val || 1) * 1.1);

      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.12 : 1;
      ctx.beginPath();
      ctx.arc(node.x as number, node.y as number, radius, 0, 2 * Math.PI, false);
      ctx.fillStyle = color;
      ctx.fill();
      if (isFocused) {
        ctx.lineWidth = 2.5 / globalScale;
        ctx.strokeStyle = '#1e293b';
        ctx.stroke();
      }
      ctx.restore();

      if (!isDimmed && globalScale > 0.55) {
        const label = node.name.length > 20 ? node.name.slice(0, 18) + '…' : node.name;
        const fontSize = Math.max(3, 11 / globalScale);
        ctx.font = `${isFocused ? '700' : '400'} ${fontSize}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#0f172a';
        ctx.globalAlpha = isDimmed ? 0.12 : 0.9;
        ctx.fillText(label, node.x as number, (node.y as number) + radius + 2);
      }
    },
    [neighborIds, selectedId, hoverId]
  );

  const paintLink = useCallback(
    (link: GraphLink, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const source = link.source as unknown as GraphNode;
      const target = link.target as unknown as GraphNode;
      if (!source || typeof source.x !== 'number' || typeof source.y !== 'number' || !target || typeof target.x !== 'number' || typeof target.y !== 'number') return;
      const isDimmed = neighborIds
        ? !(neighborIds.has(source.id) && neighborIds.has(target.id))
        : false;
      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.06 : 0.55;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1 / globalScale;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      if (!isDimmed && globalScale > 1.1) {
        const midX = (source.x + target.x) / 2;
        const midY = (source.y + target.y) / 2;
        ctx.font = `${Math.max(3, 9 / globalScale)}px Inter, sans-serif`;
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.8;
        ctx.fillText(link.relation_type.replace(/_/g, ' '), midX, midY);
      }
      ctx.restore();
    },
    [neighborIds]
  );

  useEffect(() => {
    if (!selectedId || !fgRef.current) return;
    const node = graphData.nodes.find((n) => n.id === selectedId);
    if (node && typeof node.x === 'number' && typeof node.y === 'number') {
      fgRef.current.centerAt(node.x, node.y, 600);
    }
  }, [selectedId, graphData.nodes]);

  return (
    <Box ref={containerRef} sx={{ width: '100%', height, position: 'relative', bgcolor: '#f8fafc', borderRadius: 1, overflow: 'hidden' }}>
      {graphData.nodes.length === 0 ? (
        <Typography color="text.secondary" sx={{ p: 3 }}>No entities to display.</Typography>
      ) : (
        <ForceGraph2D
          ref={fgRef}
          width={width}
          height={height}
          graphData={graphData as any}
          nodeLabel={(n: any) => `${n.name} (${n.entity_type})${n.description ? '\n' + n.description : ''}`}
          nodeCanvasObject={paintNode as any}
          nodePointerAreaPaint={(node: any, color, ctx) => {
            const radius = 3.2 + Math.min(10, (node.val || 1) * 1.1);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(node.x, node.y, radius + 2, 0, 2 * Math.PI, false);
            ctx.fill();
          }}
          linkCanvasObject={paintLink as any}
          linkDirectionalArrowLength={3}
          linkDirectionalArrowRelPos={1}
          onNodeClick={(node: any) => onSelect(node.id)}
          onNodeHover={(node: any) => setHoverId(node ? node.id : null)}
          cooldownTicks={100}
          d3VelocityDecay={0.3}
          backgroundColor="#f8fafc"
        />
      )}
    </Box>
  );
};

export default GraphView;
