import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import ForceGraph2D, { ForceGraphMethods, NodeObject, LinkObject } from 'react-force-graph-2d';
import { Box, Chip, Stack, Typography } from '@mui/material';

export type GraphViewHandle = { recenter: () => void };

export type GraphEntity = { id: string; name: string; entity_type: string; description: string | null };
export type GraphRelation = { id: string; from_entity_id: string; to_entity_id: string; relation_type: string; confidence: number | null };

type GraphNode = NodeObject & { id: string; name: string; entity_type: string; description: string | null; val: number };
type GraphLink = LinkObject & { relation_type: string; confidence: number | null };

// Space/galaxy palette: glowing jewel tones against deep space, readable at
// small radii and distinct enough to tell apart at a glance in the legend.
export const TYPE_COLORS: Record<string, string> = {
  person: '#f472b6',
  place: '#38bdf8',
  organization: '#fb923c',
  project: '#34d399',
  account: '#a78bfa',
  event: '#f87171',
  topic: '#facc15',
  trip: '#60a5fa',
  thing: '#94a3b8',
  test: '#4b5563',
};
const fallbackColor = '#94a3b8';
const SPACE_BG = '#05070f';

export const EntityLegend: React.FC<{
  counts: Record<string, number>;
  activeTypes: Set<string>;
  onToggle: (type: string) => void;
  onShowAll: () => void;
}> = ({ counts, activeTypes, onToggle, onShowAll }) => {
  const types = Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const allActive = types.every(([type]) => activeTypes.has(type));
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ rowGap: 1 }}>
      <Chip
        size="small"
        label="All"
        onClick={onShowAll}
        color={allActive ? 'primary' : 'default'}
        variant={allActive ? 'filled' : 'outlined'}
        sx={{ fontWeight: 700 }}
      />
      {types.map(([type, n]) => {
        const active = activeTypes.has(type);
        const color = TYPE_COLORS[type] || fallbackColor;
        return (
          <Chip
            key={type}
            size="small"
            label={`${type} (${n})`}
            onClick={() => onToggle(type)}
            sx={{
              bgcolor: active ? color : 'transparent',
              color: active ? '#0b1020' : color,
              border: `1px solid ${color}`,
              fontWeight: 600,
              opacity: active ? 1 : 0.55,
              transition: 'opacity 0.15s, background-color 0.15s',
            }}
          />
        );
      })}
    </Stack>
  );
};

type Star = { x: number; y: number; r: number; twinkle: number };

function makeStarfield(count: number, w: number, h: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.2 + 0.2, twinkle: Math.random() * Math.PI * 2 });
  }
  return stars;
}

const GraphView = forwardRef<GraphViewHandle, {
  entities: GraphEntity[];
  relations: GraphRelation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  height?: number;
  fillContainer?: boolean;
}>(({ entities, relations, selectedId, onSelect, height = 560, fillContainer = false }, ref) => {
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [measuredHeight, setMeasuredHeight] = useState(height);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const starsRef = useRef<Star[]>(makeStarfield(220, 1600, 1600));
  const frameRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entriesList) => {
      for (const entry of entriesList) {
        setWidth(entry.contentRect.width);
        if (fillContainer) setMeasuredHeight(entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fillContainer]);

  const canvasHeight = fillContainer ? measuredHeight : height;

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

  const paintStarfield = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    frameRef.current += 1;
    const t = frameRef.current;
    ctx.save();
    for (const star of starsRef.current) {
      const twinkle = 0.55 + 0.45 * Math.sin(t * 0.02 + star.twinkle);
      ctx.globalAlpha = twinkle * 0.8;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r / Math.max(globalScale, 0.6), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }, []);

  const paintNode = useCallback(
    (node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const x = node.x as number;
      const y = node.y as number;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return; // not yet positioned by the force simulation

      const isDimmed = neighborIds ? !neighborIds.has(node.id) : false;
      const isFocused = node.id === selectedId || node.id === hoverId;
      const color = TYPE_COLORS[node.entity_type] || fallbackColor;
      const radius = 3.4 + Math.min(11, (node.val || 1) * 1.15);

      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.1 : 1;

      // glow halo
      const glowRadius = radius * (isFocused ? 3.2 : 2.2);
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
      gradient.addColorStop(0, color + (isFocused ? 'aa' : '55'));
      gradient.addColorStop(1, color + '00');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, glowRadius, 0, 2 * Math.PI);
      ctx.fill();

      // core
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI, false);
      ctx.fillStyle = color;
      ctx.fill();
      if (isFocused) {
        ctx.lineWidth = 2 / globalScale;
        ctx.strokeStyle = '#f8fafc';
        ctx.stroke();
      }
      ctx.restore();

      if (!isDimmed && globalScale > 0.55) {
        const label = node.name.length > 20 ? node.name.slice(0, 18) + '…' : node.name;
        const fontSize = Math.max(3, 11 / globalScale);
        ctx.font = `${isFocused ? '700' : '400'} ${fontSize}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#e2e8f0';
        ctx.globalAlpha = isDimmed ? 0.1 : 0.95;
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 4;
        ctx.fillText(label, x, y + radius + 3);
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
      ctx.globalAlpha = isDimmed ? 0.04 : 0.4;
      const gradient = ctx.createLinearGradient(source.x, source.y, target.x, target.y);
      gradient.addColorStop(0, (TYPE_COLORS[source.entity_type] || fallbackColor) + 'cc');
      gradient.addColorStop(1, (TYPE_COLORS[target.entity_type] || fallbackColor) + 'cc');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 0.8 / globalScale;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      if (!isDimmed && globalScale > 1.1) {
        const midX = (source.x + target.x) / 2;
        const midY = (source.y + target.y) / 2;
        ctx.font = `${Math.max(3, 9 / globalScale)}px Inter, sans-serif`;
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.85;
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

  const recenter = useCallback(() => {
    if (!fgRef.current) return;
    // Focus the selected node, or fall back to the most-connected ("central") node.
    const targetId = selectedId || [...graphData.nodes].sort((a, b) => (b.val || 0) - (a.val || 0))[0]?.id;
    const node = graphData.nodes.find((n) => n.id === targetId);
    if (node && typeof node.x === 'number' && typeof node.y === 'number') {
      fgRef.current.centerAt(node.x, node.y, 600);
      fgRef.current.zoom(2.2, 600);
    } else {
      fgRef.current.zoomToFit(600, 60);
    }
  }, [selectedId, graphData.nodes]);

  useImperativeHandle(ref, () => ({ recenter }), [recenter]);

  return (
    <Box
      ref={containerRef}
      sx={{
        width: '100%',
        height: fillContainer ? '100%' : height,
        position: 'relative',
        bgcolor: SPACE_BG,
        backgroundImage: 'radial-gradient(ellipse at 30% 20%, rgba(99,102,241,0.18), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(236,72,153,0.12), transparent 55%)',
        borderRadius: 1,
        overflow: 'hidden',
      }}
    >
      {graphData.nodes.length === 0 ? (
        <Typography color="text.secondary" sx={{ p: 3 }}>No entities match the current filters.</Typography>
      ) : (
        <ForceGraph2D
          ref={fgRef}
          width={width}
          height={canvasHeight}
          graphData={graphData as any}
          nodeLabel={(n: any) => `${n.name} (${n.entity_type})${n.description ? '\n' + n.description : ''}`}
          onRenderFramePre={(ctx: CanvasRenderingContext2D, globalScale: number) => paintStarfield(ctx, globalScale)}
          nodeCanvasObject={paintNode as any}
          nodePointerAreaPaint={(node: any, color, ctx) => {
            const radius = 3.4 + Math.min(11, (node.val || 1) * 1.15);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(node.x, node.y, radius + 2, 0, 2 * Math.PI, false);
            ctx.fill();
          }}
          linkCanvasObject={paintLink as any}
          linkDirectionalArrowLength={3}
          linkDirectionalArrowRelPos={1}
          linkDirectionalArrowColor={() => '#64748b'}
          onNodeClick={(node: any) => onSelect(node.id)}
          onNodeHover={(node: any) => setHoverId(node ? node.id : null)}
          cooldownTicks={100}
          d3VelocityDecay={0.3}
          backgroundColor={SPACE_BG}
        />
      )}
    </Box>
  );
});

export default GraphView;
