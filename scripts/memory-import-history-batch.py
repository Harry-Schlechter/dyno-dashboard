#!/usr/bin/env python3
"""Prepare and optionally execute one bounded OpenClaw history backfill page.

Input history JSON is one sessions_history response. Candidate JSON is an
extraction result keyed to those exact owner-authored message IDs. The module
never invents source records and rejects evidence excerpts not present verbatim.
"""
import argparse
import hashlib
import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

MAX_MESSAGES = 64
MAX_PAGE_BYTES = 64000
MAX_CLAIMS_PER_SOURCE = 20


def _text(content):
    if isinstance(content, str): return content.strip()
    if isinstance(content, list):
        return chr(10).join(x.get('text', '') for x in content if isinstance(x, dict) and x.get('type') == 'text').strip()
    return ''


def _source(session_id, message):
    metadata = message.get('__openclaw') or {}
    if message.get('role') != 'user' or metadata.get('senderIsOwner') is not True:
        return None
    message_id = metadata.get('id') or message.get('id')
    excerpt = _text(message.get('content'))
    if not message_id or not excerpt or len(excerpt) > 10000: return None
    stamp = message.get('timestamp')
    occurred_at = datetime.fromtimestamp(stamp / 1000, timezone.utc).isoformat() if isinstance(stamp, (int, float)) and stamp else None
    return {'source_type':'import', 'source_key':f'openclaw-session:{session_id}:message:{message_id}',
        'title':f'Historical message {message_id}', 'excerpt':excerpt,
        **({'occurred_at':occurred_at} if occurred_at else {}), '_excerpt_sha256':hashlib.sha256(excerpt.encode()).hexdigest(),
        '_message_id':str(message_id)}


def prepare_page(history, extractions, checkpoint=None):
    """Return writes plus an uncommitted checkpoint proposal for one page."""
    if not isinstance(history, dict) or not isinstance(history.get('messages'), list): raise ValueError('history must be one sessions_history response')
    messages = history['messages']
    if len(messages) > MAX_MESSAGES or history.get('truncated') or history.get('contentTruncated') or history.get('droppedMessages'):
        raise ValueError('history page is oversized or incomplete; retrieve a smaller complete page')
    if len(json.dumps(history, ensure_ascii=False).encode()) > MAX_PAGE_BYTES: raise ValueError('history page exceeds 64 KiB')
    session_key = history.get('sessionKey')
    # The Gateway history response currently guarantees sessionKey, but may
    # omit its internal transcript ID. The stable session key is a valid scope.
    session_id = history.get('sessionId') or history.get('session_id') or session_key
    if not session_key: raise ValueError('history response must identify sessionKey')
    if checkpoint and checkpoint.get('session_id') != session_id: raise ValueError('checkpoint belongs to another session')
    by_id = {}
    for message in messages:
        meta = message.get('__openclaw') or {}
        mid = str(meta.get('id') or message.get('id') or '')
        if mid: by_id[mid] = message
    seen = set((checkpoint or {}).get('completed_message_ids', []))
    if not isinstance(extractions, list): raise ValueError('extractions must be an array')
    writes, rejected, processed = [], [], []
    for item in extractions:
        if not isinstance(item, dict): raise ValueError('each extraction must be an object')
        mid = str(item.get('message_id') or '')
        if not mid or mid not in by_id: raise ValueError(f'extraction references message not in this page: {mid}')
        message = by_id[mid]
        source = _source(session_id, message)
        if not source: raise ValueError(f'extraction source {mid} is not a verified owner-authored user turn')
        if mid in seen: rejected.append({'message_id':mid,'reason':'already_checkpointed'}); continue
        claims = item.get('claims')
        if not isinstance(claims, list) or not claims or len(claims)>MAX_CLAIMS_PER_SOURCE: raise ValueError(f'{mid} must have 1–20 extracted claims')
        validated=[]
        for c in claims:
            if not isinstance(c, dict) or not isinstance(c.get('claim'), str) or not c['claim'].strip() or len(c['claim'])>2000: raise ValueError(f'invalid claim for {mid}')
            evidence=c.get('evidence_excerpt')
            if not isinstance(evidence,str) or not evidence.strip() or evidence not in source['excerpt']: raise ValueError(f'claim evidence for {mid} must be a verbatim excerpt of the user message')
            validated.append({'claim':c['claim'].strip(), **({'entity_name':c['entity_name']} if c.get('entity_name') else {}), **({'entity_type':c['entity_type']} if c.get('entity_type') else {})})
        relationships=item.get('relationships',[])
        if not isinstance(relationships,list) or len(relationships)>50: raise ValueError(f'invalid relationships for {mid}')
        # Every edge must be traceable to a source-local claim; no free-standing edges.
        edges=[]
        for edge in relationships:
            if not isinstance(edge,dict) or not edge.get('evidence_excerpt') or edge['evidence_excerpt'] not in source['excerpt']:
                raise ValueError(f'relationship evidence for {mid} must be a verbatim source excerpt')
            edges.append({k:edge[k] for k in ('from_entity_name','from_entity_type','to_entity_name','to_entity_type','relation') if k in edge})
            if not all(edges[-1].get(k) for k in ('from_entity_name','to_entity_name','relation')): raise ValueError(f'invalid relationship endpoints for {mid}')
        source.pop('_excerpt_sha256'); source.pop('_message_id')
        source['claims']=validated
        if edges: source['relationships']=edges
        writes.append(source); processed.append(mid); seen.add(mid)
    return {'session_key':session_key,'session_id':session_id,'writes':writes,'rejected':rejected,
      'processed_message_ids':processed,'page_cursor':history.get('olderCursor'),'next_offset':history.get('nextOffset'),
      'has_more':bool(history.get('hasMore')),'checkpoint_proposal':{'session_id':session_id,
         'completed_message_ids':sorted(seen|set(processed)), 'older_cursor':history.get('olderCursor'),
         'next_offset':history.get('nextOffset'), 'has_more':bool(history.get('hasMore'))}}


def commit_checkpoint(proposal, acknowledged_ids):
    expected=set(proposal['processed_message_ids']); acknowledged=set(acknowledged_ids)
    if expected != acknowledged: raise ValueError('checkpoint withheld: every claim and relationship write must be acknowledged')
    return proposal['checkpoint_proposal']


def call_rpc(url, key, name, params):
    request=urllib.request.Request(url.rstrip('/')+'/rest/v1/rpc/'+name, data=json.dumps(params).encode(),
      headers={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(request,timeout=30) as response: return json.loads(response.read())


def execute_page(batch, rpc=call_rpc, url=None, key=None):
    """Writes are individually idempotent; on edge failure caller retries page, not advances cursor."""
    acknowledged=[]
    for payload in batch['writes']:
        claim_payload={k:v for k,v in payload.items() if k!='relationships'}
        rpc(url,key,'memory_write',{'payload':claim_payload})
        if payload.get('relationships'):
            # Strip graph-only metadata from the claim RPC payload; claim write has already succeeded.
            rpc(url,key,'memory_write_relationships',{'p_source_type':payload['source_type'],'p_source_key':payload['source_key'],'p_relationships':payload['relationships']})
        acknowledged.append(payload['source_key'].rsplit(':',1)[-1])
    return acknowledged


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('history',type=Path); parser.add_argument('extractions',type=Path)
    parser.add_argument('--checkpoint',type=Path); parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--write',action='store_true',help='execute idempotent RPC writes; requires credentials')
    args=parser.parse_args()
    history=json.loads(args.history.read_text()); extractions=json.loads(args.extractions.read_text())
    checkpoint=None
    if args.checkpoint:
        saved=json.loads(args.checkpoint.read_text())
        if saved.get('checkpoint_committed') is True and isinstance(saved.get('checkpoint'),dict):
            checkpoint=saved['checkpoint']
        elif isinstance(saved.get('checkpoint_proposal'),dict):
            checkpoint=saved['checkpoint_proposal']
        else:
            raise SystemExit('checkpoint file has no committed checkpoint; do not advance from a dry-run or failed page')
    batch=prepare_page(history,extractions,checkpoint)
    result={'batch':batch,'checkpoint_committed':False}
    if args.write:
        url=os.environ.get('SUPABASE_URL'); key=os.environ.get('SUPABASE_SERVICE_KEY')
        if not url or not key: raise SystemExit('--write requires SUPABASE_URL and SUPABASE_SERVICE_KEY')
        ack=execute_page(batch,url=url,key=key)
        committed=commit_checkpoint(batch,ack); result.update({'checkpoint':committed,'checkpoint_committed':True})
    fd=os.open(args.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f: json.dump(result,f,indent=2,ensure_ascii=False)

if __name__=='__main__': main()
