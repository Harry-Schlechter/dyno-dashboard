import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Collapse, IconButton, Paper, Slider,
  Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import GpsFixedIcon from '@mui/icons-material/GpsFixed';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterListIcon from '@mui/icons-material/FilterList';
import { supabase } from '../lib/supabase';
import { correctMemoryClaim } from '../lib/memory/correct';
import GraphView, { EntityLegend, GraphEntity, GraphRelation, GraphViewHandle, TYPE_COLORS } from '../lib/memory/GraphView';
import EntityTimeline, { TimelineClaim } from '../lib/memory/EntityTimeline';

type Entity = GraphEntity;
type Claim = { id: string; claim: string; status: string; occurred_at: string | null; created_at: string; entity_id: string | null; source_id: string | null; supersedes_id: string | null };
type Source = { id: string; title: string; source_type: string; excerpt: string | null; source_uri: string | null; occurred_at: string | null };
type Relation = GraphRelation;
type ClaimEntityLink = { claim_id: string; entity_id: string };

const ALL_ENTITY_TYPES = ['person', 'place', 'organization', 'project', 'account', 'event', 'topic', 'trip', 'thing'];
const MIN_TIMELINE_HEIGHT = 160;
const MIN_SIDE_WIDTH = 260;

const MemoryPage: React.FC = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [query, setQuery] = useState('');
  const [entities, setEntities] = useState<Entity[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [relations, setRelations] = useState<Relation[]>([]);
  const [claimEntityLinks, setClaimEntityLinks] = useState<ClaimEntityLink[]>([]);
  const [selected, setSelected] = useState<Entity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hops, setHops] = useState(2);
  const [activeTypes, setActiveTypes] = useState<Set<string>>(new Set(ALL_ENTITY_TYPES));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [panelLayout, setPanelLayout] = useState<'bottom' | 'side'>('bottom');
  const [timelineHeight, setTimelineHeight] = useState(260);
  const [sidePanelWidth, setSidePanelWidth] = useState(360);
  const resizing = useRef<{ startPos: number; startSize: number } | null>(null);
  const graphRef = useRef<GraphViewHandle>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [correctingClaimId, setCorrectingClaimId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionSaving, setCorrectionSaving] = useState(false);
  const [correctionMessage, setCorrectionMessage] = useState('');

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const isSide = panelLayout === 'side';

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      if (isSide) {
        const delta = resizing.current.startPos - e.clientX;
        setSidePanelWidth(Math.min(window.innerWidth - 300, Math.max(MIN_SIDE_WIDTH, resizing.current.startSize + delta)));
      } else {
        const delta = resizing.current.startPos - e.clientY;
        setTimelineHeight(Math.min(window.innerHeight - 160, Math.max(MIN_TIMELINE_HEIGHT, resizing.current.startSize + delta)));
      }
    };
    const onUp = () => { resizing.current = null; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [isSide]);

  useEffect(() => { let live = true;
    (async () => { setLoading(true); setError('');
      const [er, cr, rr, cel] = await Promise.all([
        supabase.from('memory_entities').select('id,name,entity_type,description').eq('status','active').order('name').limit(1000),
        supabase.from('memory_claims').select('id,claim,status,occurred_at,created_at,entity_id,source_id,supersedes_id').in('status',['active','superseded']).order('created_at',{ascending:false}).limit(2000),
        supabase.from('memory_relationships').select('id,from_entity_id,to_entity_id,relation_type,confidence').eq('status','active').limit(3000),
        supabase.from('memory_claim_entities').select('claim_id,entity_id').limit(5000),
      ]);
      if (!live) return;
      if (er.error || cr.error || rr.error || cel.error) { setError(er.error?.message || cr.error?.message || rr.error?.message || cel.error?.message || 'Could not load memory'); setLoading(false); return; }
      const es=(er.data||[]) as Entity[], cs=(cr.data||[]) as Claim[], rs=(rr.data||[]) as Relation[], cls=(cel.data||[]) as ClaimEntityLink[];
      setEntities(es); setClaims(cs); setRelations(rs); setClaimEntityLinks(cls);
      setSelected(current => current && es.some(e=>e.id===current.id) ? current : null);
      const ids=Array.from(new Set(cs.map(c=>c.source_id).filter(Boolean))) as string[];
      if (ids.length) { const {data,error:se}=await supabase.from('memory_sources').select('id,title,source_type,excerpt,source_uri,occurred_at').in('id',ids); if (!live)return; if(se)setError(se.message); else setSources((data||[]) as Source[]); }
      else setSources([]);
      setLoading(false);
    })(); return () => { live=false; };
  }, [refreshToken]);

  const entityMap = useMemo(()=>new Map(entities.map(e=>[e.id,e])),[entities]);
  const sourceMap = useMemo(()=>new Map(sources.map(s=>[s.id,s])),[sources]);
  const claimsByEntity = useMemo(() => {
    const m = new Map<string, Set<string>>();
    claimEntityLinks.forEach(({claim_id, entity_id}) => {
      if (!m.has(entity_id)) m.set(entity_id, new Set());
      m.get(entity_id)!.add(claim_id);
    });
    // fall back to legacy single entity_id column for claims predating the link table
    claims.forEach(c => { if (c.entity_id) { if (!m.has(c.entity_id)) m.set(c.entity_id, new Set()); m.get(c.entity_id)!.add(c.id); } });
    return m;
  }, [claimEntityLinks, claims]);
  const claimMap = useMemo(()=>new Map(claims.map(c=>[c.id,c])),[claims]);
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    entities.forEach(e => { counts[e.entity_type] = (counts[e.entity_type] || 0) + 1; });
    return counts;
  }, [entities]);

  const typeFiltered = useMemo(() => entities.filter(e => activeTypes.has(e.entity_type)), [entities, activeTypes]);
  const typeFilteredIds = useMemo(() => new Set(typeFiltered.map(e => e.id)), [typeFiltered]);

  // Mobile: no graph/traversal, just a flat searchable+filterable list of entities.
  const mobileList = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const matches = needle
      ? typeFiltered.filter(e =>
          (e.name + ' ' + (e.description || '') + ' ' + e.entity_type).toLocaleLowerCase().includes(needle) ||
          Array.from(claimsByEntity.get(e.id) || []).some(cid => claimMap.get(cid)?.claim.toLocaleLowerCase().includes(needle)))
      : typeFiltered;
    return [...matches].sort((a, b) => (claimsByEntity.get(b.id)?.size || 0) - (claimsByEntity.get(a.id)?.size || 0));
  }, [typeFiltered, query, claimsByEntity, claimMap]);

  const visible = useMemo(() => {
    if (!typeFiltered.length) return [] as Entity[];
    const needle=query.trim().toLocaleLowerCase();
    const matches=needle ? typeFiltered.filter(e=>(e.name+' '+(e.description||'')+' '+e.entity_type).toLocaleLowerCase().includes(needle) || Array.from(claimsByEntity.get(e.id)||[]).some(cid=>claimMap.get(cid)?.claim.toLocaleLowerCase().includes(needle))) : [];
    const root=matches[0] || (selected && typeFilteredIds.has(selected.id) ? selected : null);
    if (!root) return typeFiltered.slice(0, 250);
    const seen=new Set<string>([root.id]); let frontier=[...seen];
    for(let depth=0;depth<hops;depth++){const next:string[]=[]; for(const r of relations){let n:string|undefined; if(frontier.includes(r.from_entity_id))n=r.to_entity_id; else if(frontier.includes(r.to_entity_id))n=r.from_entity_id; if(n&&typeFilteredIds.has(n)&&!seen.has(n)){seen.add(n);next.push(n);}} frontier=next; if(!frontier.length)break;}
    if (needle) matches.forEach(e=>seen.add(e.id));
    return typeFiltered.filter(e=>seen.has(e.id)).slice(0,250);
  },[typeFiltered,typeFilteredIds,relations,selected,hops,query,claimsByEntity,claimMap]);

  const activeIds=new Set(visible.map(e=>e.id));
  const shownRelations=relations.filter(r=>activeIds.has(r.from_entity_id)&&activeIds.has(r.to_entity_id));

  const supersededByMap = useMemo(() => {
    const m = new Map<string, string>();
    claims.forEach(c => { if (c.supersedes_id) m.set(c.supersedes_id, c.id); });
    return m;
  }, [claims]);

  const selectedTimelineClaims: TimelineClaim[] = useMemo(() => {
    if (!selected) return [];
    const ids = Array.from(claimsByEntity.get(selected.id) || []);
    return ids.map(id => claimMap.get(id)).filter(Boolean).map((c) => {
      const claim = c as Claim;
      const source = claim.source_id ? sourceMap.get(claim.source_id) : undefined;
      const supersedesClaim = claim.supersedes_id ? claimMap.get(claim.supersedes_id)?.claim || null : null;
      const supersededById = supersededByMap.get(claim.id);
      const supersededByClaim = supersededById ? claimMap.get(supersededById)?.claim || null : null;
      const isCorrection = source?.source_type === 'manual' && source.title?.startsWith('Correction:');
      return {
        id: claim.id, claim: claim.claim, status: claim.status, occurred_at: claim.occurred_at, created_at: claim.created_at,
        sourceTitle: source?.title || null, sourceExcerpt: isCorrection ? null : (source?.excerpt || null), sourceType: source?.source_type || null,
        supersedesClaim, supersededByClaim, correctionReason: isCorrection ? (source?.excerpt || null) : null,
      };
    });
  }, [selected, claimsByEntity, claimMap, sourceMap, supersededByMap]);

  const toggleType = (type: string) => {
    setActiveTypes(prev => {
      const allActive = ALL_ENTITY_TYPES.every(t => prev.has(t));
      // Clicking a type while everything is shown isolates just that type,
      // rather than hiding it (hiding the one you clicked felt backwards).
      if (allActive) return new Set([type]);
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next.size ? next : new Set(ALL_ENTITY_TYPES);
    });
  };
  const showAllTypes = () => setActiveTypes(new Set(ALL_ENTITY_TYPES));

  const saveCorrection = async () => {
    if (!correctingClaimId) return; setCorrectionSaving(true); setCorrectionMessage('');
    try {
      await correctMemoryClaim(supabase, correctingClaimId, correctionText, correctionReason);
      setCorrectionMessage('Correction saved. The previous claim was superseded.');
      setCorrectingClaimId(null); setCorrectionText(''); setCorrectionReason(''); setRefreshToken(n => n + 1);
    } catch (e) {
      setCorrectionMessage(e instanceof Error ? e.message : 'Could not save correction.');
    } finally {
      setCorrectionSaving(false);
    }
  };

  const graphPanel = (
    <Paper variant="outlined" sx={{ flex: '1 1 auto', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
      {loading ? (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
          <CircularProgress size={28} />
        </Box>
      ) : (
        <GraphView
          ref={graphRef}
          entities={visible}
          relations={shownRelations}
          selectedId={selected?.id || null}
          onSelect={(id) => setSelected(entityMap.get(id) || null)}
          fillContainer
        />
      )}
    </Paper>
  );

  const toolbar = (
    <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
      <Tooltip title={selected ? 'Center on selected node' : 'Center on most-connected node'}>
        <IconButton size="small" onClick={() => graphRef.current?.recenter()}><GpsFixedIcon fontSize="small" /></IconButton>
      </Tooltip>
      <ToggleButtonGroup size="small" exclusive value={panelLayout} onChange={(_, v) => v && setPanelLayout(v)}>
        <ToggleButton value="bottom" aria-label="Timeline at bottom">
          <Tooltip title="Timeline at bottom"><ViewAgendaIcon fontSize="small" /></Tooltip>
        </ToggleButton>
        <ToggleButton value="side" aria-label="Timeline on side">
          <Tooltip title="Timeline on side"><ViewSidebarIcon fontSize="small" /></Tooltip>
        </ToggleButton>
      </ToggleButtonGroup>
      <Tooltip title={fullscreen ? 'Exit full screen' : 'Full screen'}>
        <IconButton size="small" onClick={() => setFullscreen(v => !v)}>
          {fullscreen ? <FullscreenExitIcon fontSize="small" /> : <FullscreenIcon fontSize="small" />}
        </IconButton>
      </Tooltip>
    </Stack>
  );

  const resizeHandle = (
    <Box
      onMouseDown={(e) => { resizing.current = { startPos: isSide ? e.clientX : e.clientY, startSize: isSide ? sidePanelWidth : timelineHeight }; }}
      sx={{
        flex: '0 0 10px',
        cursor: isSide ? 'col-resize' : 'row-resize',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        '&:hover > div, &:active > div': { bgcolor: 'primary.main' },
      }}
    >
      <Box sx={{
        bgcolor: 'rgba(255,255,255,0.14)', borderRadius: 999, transition: 'background-color 0.15s',
        width: isSide ? 3 : 32, height: isSide ? 32 : 3,
      }} />
    </Box>
  );

  const detailPanel = selected ? (
    <>
      {resizeHandle}
      <Paper variant="outlined" sx={isSide ? { flex: `0 0 ${sidePanelWidth}px`, overflow: 'hidden' } : { flex: `0 0 ${timelineHeight}px`, overflow: 'hidden' }}>
        {correctionMessage && <Alert severity={correctionMessage.startsWith('Correction saved') ? 'success' : 'error'} role="status" sx={{ m: 1 }} onClose={() => setCorrectionMessage('')}>{correctionMessage}</Alert>}
        <EntityTimeline
          entity={selected}
          claims={selectedTimelineClaims}
          onClose={() => setSelected(null)}
          onCorrect={(claimId, text) => { setCorrectionMessage(''); setCorrectingClaimId(claimId); setCorrectionText(text); setCorrectionReason(''); }}
          horizontal={!isSide}
        />
        {correctingClaimId && (
          <Box sx={{ p: 2, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <Stack spacing={1.5}>
              <TextField fullWidth multiline minRows={2} label="Corrected claim" value={correctionText} inputProps={{ maxLength: 2000 }} onChange={e => setCorrectionText(e.target.value)} />
              <TextField fullWidth multiline minRows={1} label="Correction note (optional)" value={correctionReason} inputProps={{ maxLength: 1000 }} onChange={e => setCorrectionReason(e.target.value)} />
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="contained" disabled={correctionSaving || !correctionText.trim()} onClick={saveCorrection}>{correctionSaving ? 'Saving…' : 'Save correction'}</Button>
                <Button size="small" disabled={correctionSaving} onClick={() => { setCorrectingClaimId(null); setCorrectionMessage(''); }}>Cancel</Button>
              </Stack>
            </Stack>
          </Box>
        )}
      </Paper>
    </>
  ) : null;

  const searchAndFilters = (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <TextField
          fullWidth size="small" value={query} onChange={e => setQuery(e.target.value)}
          placeholder="Search entities, descriptions, or claims"
          InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.secondary' }} fontSize="small" /> }}
        />
        {selected && (
          <Autocomplete
            options={entities}
            getOptionLabel={(e) => e.name}
            value={selected}
            onChange={(_, v) => setSelected(v)}
            size="small"
            sx={{ minWidth: 220, flexShrink: 0 }}
            renderInput={(params) => <TextField {...params} placeholder="Jump to node" />}
          />
        )}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 200, flexShrink: 0 }}>
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>Depth {hops}</Typography>
          <Slider min={1} max={4} step={1} value={hops} onChange={(_, v) => setHops(v as number)} aria-label="Traversal depth" size="small" />
        </Stack>
      </Stack>
      <Box sx={{ mt: 1.5 }}><EntityLegend counts={typeCounts} activeTypes={activeTypes} onToggle={toggleType} onShowAll={showAllTypes} /></Box>
    </>
  );

  if (isMobile) {
    return (
      <Box sx={{ p: 2, pb: 4 }}>
        {selected ? (
          <>
            <Button
              size="small"
              startIcon={<ChevronLeftIcon />}
              onClick={() => setSelected(null)}
              sx={{ mb: 1, color: 'text.secondary' }}
            >
              All entities
            </Button>
            {correctionMessage && (
              <Alert severity={correctionMessage.startsWith('Correction saved') ? 'success' : 'error'} role="status" sx={{ mb: 1.5 }} onClose={() => setCorrectionMessage('')}>
                {correctionMessage}
              </Alert>
            )}
            <Paper variant="outlined" sx={{ height: 'calc(100vh - 160px)', overflow: 'hidden' }}>
              <EntityTimeline
                entity={selected}
                claims={selectedTimelineClaims}
                onClose={() => setSelected(null)}
                onCorrect={(claimId, text) => { setCorrectionMessage(''); setCorrectingClaimId(claimId); setCorrectionText(text); setCorrectionReason(''); }}
              />
            </Paper>
            {correctingClaimId && (
              <Paper variant="outlined" sx={{ p: 2, mt: 1.5 }}>
                <Stack spacing={1.5}>
                  <TextField fullWidth multiline minRows={2} label="Corrected claim" value={correctionText} inputProps={{ maxLength: 2000 }} onChange={e => setCorrectionText(e.target.value)} />
                  <TextField fullWidth multiline minRows={1} label="Correction note (optional)" value={correctionReason} inputProps={{ maxLength: 1000 }} onChange={e => setCorrectionReason(e.target.value)} />
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="contained" disabled={correctionSaving || !correctionText.trim()} onClick={saveCorrection}>{correctionSaving ? 'Saving…' : 'Save correction'}</Button>
                    <Button size="small" disabled={correctionSaving} onClick={() => { setCorrectingClaimId(null); setCorrectionMessage(''); }}>Cancel</Button>
                  </Stack>
                </Stack>
              </Paper>
            )}
          </>
        ) : (
          <>
            <Typography variant="h5" fontWeight={700} gutterBottom>Memory</Typography>
            <TextField
              fullWidth size="small" value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search entities, descriptions, or claims"
              InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.secondary' }} fontSize="small" /> }}
              sx={{ mb: 1.5 }}
            />
            <Button
              size="small"
              onClick={() => setMobileFiltersOpen(v => !v)}
              startIcon={<FilterListIcon fontSize="small" />}
              endIcon={<ExpandMoreIcon fontSize="small" sx={{ transform: mobileFiltersOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />}
              sx={{ mb: 1, color: 'text.secondary' }}
            >
              Filters{activeTypes.size < ALL_ENTITY_TYPES.length ? ` (${activeTypes.size})` : ''}
            </Button>
            <Collapse in={mobileFiltersOpen}>
              <Box sx={{ mb: 2 }}><EntityLegend counts={typeCounts} activeTypes={activeTypes} onToggle={toggleType} onShowAll={showAllTypes} /></Box>
            </Collapse>
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={28} /></Box>
            ) : (
              <Stack spacing={1}>
                {mobileList.map((e) => {
                  const count = claimsByEntity.get(e.id)?.size || 0;
                  const color = TYPE_COLORS[e.entity_type] || '#94a3b8';
                  return (
                    <Paper
                      key={e.id}
                      variant="outlined"
                      onClick={() => setSelected(e)}
                      sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer', '&:active': { bgcolor: 'action.hover' } }}
                    >
                      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body1" fontWeight={600} noWrap>{e.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {e.entity_type} · {count} claim{count === 1 ? '' : 's'}
                        </Typography>
                      </Box>
                      <ChevronRightIcon fontSize="small" color="disabled" />
                    </Paper>
                  );
                })}
                {mobileList.length === 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
                    No entities match the current search or filters.
                  </Typography>
                )}
              </Stack>
            )}
          </>
        )}
      </Box>
    );
  }

  if (fullscreen) {
    return (
      <Box sx={{ position: 'fixed', inset: 0, zIndex: 1300, bgcolor: 'background.default', p: 2, display: 'flex', flexDirection: 'column' }}>
        <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ flex: '0 0 auto', pb: 1.5 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>{searchAndFilters}</Box>
          {toolbar}
        </Stack>
        <Stack direction={isSide ? 'row' : 'column'} sx={{ flex: '1 1 auto', minHeight: 0 }} spacing={0}>
          {graphPanel}
          {detailPanel}
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1280, mx: 'auto', p: { xs: 2, md: 4 } }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>Memory graph</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Entities and relationships, with semantic + keyword hybrid search under the hood. Graph display is capped at 250 nodes and traversal at 4 hops.
      </Typography>
      <Stack direction="row" spacing={2} alignItems="flex-start">
        <Box sx={{ flex: 1, minWidth: 0 }}>{searchAndFilters}</Box>
        {toolbar}
      </Stack>
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      <Stack direction={isSide ? 'row' : 'column'} sx={{ mt: 2, height: 620 }} spacing={0}>
        {graphPanel}
        {detailPanel}
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        Showing {visible.length} nodes · {shownRelations.length} relationships. Scroll to zoom, drag to pan, click a node for its timeline, hover to highlight connections.
      </Typography>
    </Box>
  );
};
export default MemoryPage;
