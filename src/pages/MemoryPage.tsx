import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Divider, Paper, Slider, Stack, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { supabase } from '../lib/supabase';
import { ingestMemory, parseMemoryImport } from '../lib/memory/ingest';
import { correctMemoryClaim } from '../lib/memory/correct';
import GraphView, { EntityLegend, GraphEntity, GraphRelation } from '../lib/memory/GraphView';

type Entity = GraphEntity;
type Claim = { id: string; claim: string; status: string; occurred_at: string | null; created_at: string; entity_id: string | null; source_id: string | null };
type Source = { id: string; title: string; source_type: string; excerpt: string | null; source_uri: string | null; occurred_at: string | null };
type Relation = GraphRelation;
type ClaimEntityLink = { claim_id: string; entity_id: string };

const MemoryPage: React.FC = () => {
  const [query, setQuery] = useState(''); const [entities, setEntities] = useState<Entity[]>([]); const [claims, setClaims] = useState<Claim[]>([]);
  const [sources, setSources] = useState<Source[]>([]); const [relations, setRelations] = useState<Relation[]>([]);
  const [claimEntityLinks, setClaimEntityLinks] = useState<ClaimEntityLink[]>([]);
  const [selected, setSelected] = useState<Entity | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [hops, setHops] = useState(2);
  const [importText, setImportText] = useState(''); const [importing, setImporting] = useState(false); const [importMessage, setImportMessage] = useState('');
  const [refreshToken, setRefreshToken] = useState(0); const [correctingClaimId, setCorrectingClaimId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState(''); const [correctionReason, setCorrectionReason] = useState('');
  const [correctionSaving, setCorrectionSaving] = useState(false); const [correctionMessage, setCorrectionMessage] = useState('');
  useEffect(() => { let live = true;
    (async () => { setLoading(true); setError('');
      const [er, cr, rr, cel] = await Promise.all([
        supabase.from('memory_entities').select('id,name,entity_type,description').eq('status','active').order('name').limit(1000),
        supabase.from('memory_claims').select('id,claim,status,occurred_at,created_at,entity_id,source_id').eq('status','active').order('created_at',{ascending:false}).limit(2000),
        supabase.from('memory_relationships').select('id,from_entity_id,to_entity_id,relation_type,confidence').eq('status','active').limit(3000),
        supabase.from('memory_claim_entities').select('claim_id,entity_id').limit(5000),
      ]);
      if (!live) return;
      if (er.error || cr.error || rr.error || cel.error) { setError(er.error?.message || cr.error?.message || rr.error?.message || cel.error?.message || 'Could not load memory'); setLoading(false); return; }
      const es=(er.data||[]) as Entity[], cs=(cr.data||[]) as Claim[], rs=(rr.data||[]) as Relation[], cls=(cel.data||[]) as ClaimEntityLink[];
      setEntities(es); setClaims(cs); setRelations(rs); setClaimEntityLinks(cls);
      setSelected(current => current && es.some(e=>e.id===current.id) ? current : es[0] || null);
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
  const visible = useMemo(() => {
    if (!entities.length) return [] as Entity[];
    const needle=query.trim().toLocaleLowerCase();
    const matches=needle ? entities.filter(e=>(e.name+' '+(e.description||'')+' '+e.entity_type).toLocaleLowerCase().includes(needle) || Array.from(claimsByEntity.get(e.id)||[]).some(cid=>claimMap.get(cid)?.claim.toLocaleLowerCase().includes(needle))) : [];
    const root=matches[0] || selected || entities[0]; const seen=new Set<string>(root?[root.id]:[]); let frontier=[...seen];
    for(let depth=0;depth<hops;depth++){const next:string[]=[]; for(const r of relations){let n:string|undefined; if(frontier.includes(r.from_entity_id))n=r.to_entity_id; else if(frontier.includes(r.to_entity_id))n=r.from_entity_id; if(n&&entityMap.has(n)&&!seen.has(n)){seen.add(n);next.push(n);}} frontier=next; if(!frontier.length)break;}
    if (needle) matches.forEach(e=>seen.add(e.id));
    return entities.filter(e=>seen.has(e.id)).slice(0,250);
  },[entities,relations,selected,hops,query,claimsByEntity,claimMap,entityMap]);
  const activeIds=new Set(visible.map(e=>e.id)); const shownRelations=relations.filter(r=>activeIds.has(r.from_entity_id)&&activeIds.has(r.to_entity_id));
  const selectedClaimIds = selected ? Array.from(claimsByEntity.get(selected.id)||[]) : [];
  const selectedClaims = selectedClaimIds.map(id=>claimMap.get(id)).filter(Boolean) as Claim[];
  const linkedClaimIds = new Set(claimEntityLinks.map(l=>l.claim_id));
  const unlinkedClaims = claims.filter(c=>!c.entity_id && !linkedClaimIds.has(c.id));
  const saveCorrection=async()=>{
    if(!correctingClaimId)return; setCorrectionSaving(true); setCorrectionMessage('');
    try{await correctMemoryClaim(supabase,correctingClaimId,correctionText,correctionReason);setCorrectionMessage('Correction saved. The previous claim was preserved as superseded.');setCorrectingClaimId(null);setCorrectionText('');setCorrectionReason('');setRefreshToken(n=>n+1);}
    catch(e){setCorrectionMessage(e instanceof Error?e.message:'Could not save correction.');}
    finally{setCorrectionSaving(false);}
  };
  const renderClaim=(c:Claim)=><Box key={c.id} sx={{py:1,borderBottom:1,borderColor:'divider'}}>
    <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="flex-start"><Typography variant="body2" sx={{whiteSpace:'pre-wrap',flex:1}}>{c.claim}</Typography><Button size="small" onClick={()=>{setCorrectionMessage('');setCorrectingClaimId(c.id);setCorrectionText(c.claim);setCorrectionReason('');}}>Correct</Button></Stack>
    <Typography variant="caption" color="text.secondary">{c.occurred_at?new Date(c.occurred_at).toLocaleDateString():'Undated'} · {c.source_id&&sourceMap.get(c.source_id)?sourceMap.get(c.source_id)?.title:'No source linked'}</Typography>
    {c.source_id&&sourceMap.get(c.source_id)?.excerpt&&<Typography variant="caption" display="block" color="text.secondary">{sourceMap.get(c.source_id)?.excerpt}</Typography>}
    {correctingClaimId===c.id&&<Stack spacing={1} sx={{mt:1}}><TextField fullWidth multiline minRows={2} label="Corrected claim" value={correctionText} inputProps={{maxLength:2000}} onChange={e=>setCorrectionText(e.target.value)}/><TextField fullWidth multiline minRows={1} label="Correction note (optional)" value={correctionReason} inputProps={{maxLength:1000}} onChange={e=>setCorrectionReason(e.target.value)}/><Stack direction="row" spacing={1}><Button size="small" variant="contained" disabled={correctionSaving||!correctionText.trim()} onClick={saveCorrection}>{correctionSaving?'Saving…':'Save correction'}</Button><Button size="small" disabled={correctionSaving} onClick={()=>{setCorrectingClaimId(null);setCorrectionMessage('');}}>Cancel</Button></Stack></Stack>}
  </Box>;
  return <Box sx={{maxWidth:1280,mx:'auto',p:{xs:2,md:4}}}>
    <Typography variant="h4" fontWeight={700} gutterBottom>Memory graph</Typography>
    <Typography color="text.secondary" sx={{mb:2}}>Source-backed entities and relationships, with semantic + keyword hybrid search under the hood. Graph display is capped at 250 nodes and traversal at 4 hops.</Typography>
    <Paper variant="outlined" sx={{p:2,mb:2}}><Typography variant="h6">Import source-backed claims</Typography><Typography variant="body2" color="text.secondary" sx={{mb:1}}>Paste one JSON object. Use only material you intend to retain; each source key is a stable retry key.</Typography>
      <TextField fullWidth multiline minRows={4} maxRows={10} value={importText} onChange={e=>setImportText(e.target.value)} placeholder={'{"source_type":"note","source_key":"notes:unique-id","title":"Note title","excerpt":"Evidence excerpt","claims":[{"claim":"A supported claim","entity_name":"Optional entity","entity_type":"topic"}]}'} inputProps={{'aria-label':'Source-backed memory import JSON'}}/>
      <Stack direction="row" spacing={2} alignItems="center" sx={{mt:1}}><Button disabled={importing||!importText.trim()} variant="contained" onClick={async()=>{setImporting(true);setImportMessage('');try{const result=await ingestMemory(supabase,parseMemoryImport(importText));setImportMessage('Imported '+result.inserted+' new claim(s); retries are deduplicated.');setRefreshToken(n=>n+1);}catch(e){setImportMessage(e instanceof Error?e.message:'Import failed.');}finally{setImporting(false);}}}>{importing?'Importing…':'Import'}</Button>{importMessage&&<Typography role="status" variant="body2">{importMessage}</Typography>}</Stack>
    </Paper>
    <Stack direction={{xs:'column',sm:'row'}} spacing={2} alignItems={{sm:'center'}}>
      <TextField fullWidth value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search entities, descriptions, or claims" InputProps={{startAdornment:<SearchIcon sx={{mr:1,color:'text.secondary'}}/>}}/>
      <Box sx={{minWidth:210}}><Typography variant="caption">Traversal depth: {hops} hops</Typography><Slider min={1} max={4} step={1} value={hops} onChange={(_,v)=>setHops(v as number)} aria-label="Traversal depth"/></Box>
    </Stack>
    <Box sx={{mt:1.5}}><EntityLegend counts={typeCounts} /></Box>
    {error&&<Alert severity="error" sx={{mt:2}}>{error}</Alert>}
    <Stack direction={{xs:'column',lg:'row'}} spacing={2} sx={{mt:2,alignItems:'stretch'}}>
      <Paper variant="outlined" sx={{flex:'1 1 70%',minWidth:0,overflow:'hidden',position:'relative'}}>
        {loading?<CircularProgress sx={{m:4}}/>:
          <GraphView
            entities={visible}
            relations={shownRelations}
            selectedId={selected?.id || null}
            onSelect={(id)=>setSelected(entityMap.get(id)||null)}
            height={600}
          />
        }
      </Paper>
      <Paper variant="outlined" sx={{p:2,flex:'0 0 300px',maxHeight:'min(66vh,600px)',overflow:'auto'}}><Typography variant="h6">Entity details</Typography><Divider sx={{my:1.5}}/>
        {correctionMessage&&<Alert severity={correctionMessage.startsWith('Correction saved')?'success':'error'} role="status" sx={{mb:1}}>{correctionMessage}</Alert>}
        {selected?<><Typography variant="subtitle1" fontWeight={700}>{selected.name}</Typography><Typography variant="caption" color="text.secondary">{selected.entity_type}</Typography><Typography sx={{my:1,whiteSpace:'pre-wrap'}}>{selected.description||'No description.'}</Typography><Typography variant="subtitle2" sx={{mt:2}}>Claims ({selectedClaims.length})</Typography>{selectedClaims.slice(0,30).map(renderClaim)}</>:<Typography color="text.secondary">Select a node to inspect linked claims and evidence.</Typography>}
        <Typography variant="subtitle2" sx={{mt:2}}>Unlinked claims ({unlinkedClaims.length})</Typography>{unlinkedClaims.slice(0,30).map(renderClaim)}
      </Paper>
    </Stack><Typography variant="caption" color="text.secondary" sx={{display:'block',mt:1}}>Showing {visible.length} nodes · {shownRelations.length} relationships. Scroll to zoom, drag to pan, click a node to inspect, hover to highlight its connections.</Typography>
  </Box>;
};
export default MemoryPage;
