#!/usr/bin/env python3
"""Prepare a model extraction request or process one bounded history page.

The shared JSON contract is also used by the live capture prompt. The Gateway
agent supplies actual page JSON and model-generated extractions; this script
validates evidence, proposes a resumable cursor, and optionally writes via RPC.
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
CONTRACT_PATH = Path(__file__).resolve().parent.parent / 'src/lib/memory/openclaw/extraction-contract.json'
EXTRACTION_CONTRACT = json.loads(CONTRACT_PATH.read_text())


def _text(content):
    if isinstance(content, str): return content.strip()
    if isinstance(content, list):
        return chr(10).join(x.get('text', '') for x in content if isinstance(x, dict) and x.get('type') == 'text').strip()
    return ''


def _metadata(message):
    return message.get('__openclaw') or message.get('metadata') or {}


def _owner_source(session_id, message):
    metadata = _metadata(message)
    if message.get('role') != 'user' or metadata.get('senderIsOwner') is not True: return None
    message_id = metadata.get('id') or message.get('id')
    excerpt = _text(message.get('content'))
    if not message_id or not excerpt or len(excerpt) > 10000: return None
    stamp = message.get('timestamp')
    occurred_at = datetime.fromtimestamp(stamp / 1000, timezone.utc).isoformat() if isinstance(stamp, (int, float)) and stamp else None
    return {'message_id':str(message_id), 'excerpt':excerpt, 'occurred_at':occurred_at}


def _validate_history(history):
    if not isinstance(history, dict) or not isinstance(history.get('messages'), list): raise ValueError('history must be one sessions_history response')
    messages = history['messages']
    if len(messages) > MAX_MESSAGES or history.get('truncated') or history.get('contentTruncated') or history.get('droppedMessages'):
        raise ValueError('history page is oversized or incomplete; retrieve a smaller complete page')
    if len(json.dumps(history, ensure_ascii=False).encode()) > MAX_PAGE_BYTES: raise ValueError('history page exceeds 64 KiB')
    session_key = history.get('sessionKey')
    if not session_key: raise ValueError('history response must identify sessionKey')
    return messages, session_key


def build_extraction_request(history, mode='historical-backfill'):
    """Render the one actual shared extraction prompt for backfill and daily pages."""
    messages, session_key = _validate_history(history)
    context=[]
    for message in messages:
        if message.get('role') not in ('user','assistant'): continue
        excerpt=_text(message.get('content'))
        if not excerpt: continue
        metadata=_metadata(message)
        message_id=str(metadata.get('id') or message.get('id') or '')
        if not message_id: continue
        context.append({'message_id':message_id,'role':message['role'],
            'owner_evidence':message['role']=='user' and metadata.get('senderIsOwner') is True,
            'timestamp':message.get('timestamp'),'content':excerpt})
    return {'mode':mode,'session_key':session_key,
        'instructions':EXTRACTION_CONTRACT['shared_rules'],
        'output_contract':EXTRACTION_CONTRACT['history_output_contract'],
        'conversation_context':context}


def _source_group_key(session_id, message_ids):
    digest=hashlib.sha256(chr(0).join(sorted(message_ids)).encode()).hexdigest()[:32]
    return f'openclaw-session:{session_id}:evidence:{digest}'


def prepare_page(history, extractions, checkpoint=None, mode='historical-backfill', transcript_session_id=None):
    """Validate one page and return writes plus a checkpoint proposal."""
    messages, session_key = _validate_history(history)
    session_id=history.get('sessionId') or history.get('session_id') or transcript_session_id or session_key
    if checkpoint and checkpoint.get('session_key') != session_key: raise ValueError('checkpoint belongs to another session')
    if checkpoint and checkpoint.get('mode') != mode: raise ValueError('checkpoint mode mismatch')
    if checkpoint and checkpoint.get('session_id') and checkpoint.get('session_id') != session_id: raise ValueError('checkpoint transcript scope mismatch')
    by_id={}
    owner_ids=[]
    for message in messages:
        meta=_metadata(message); mid=str(meta.get('id') or message.get('id') or '')
        if mid:
            by_id[mid]=message
            if _owner_source(session_id,message): owner_ids.append(mid)
    seen_ids=set((checkpoint or {}).get('completed_message_ids',[]))
    if not isinstance(extractions,list): raise ValueError('extractions must be a JSON array')
    writes=[]; rejected=[]; local_source_keys=set()
    for item in extractions:
        if not isinstance(item,dict): raise ValueError('each extraction group must be an object')
        evidence=item.get('supporting_messages')
        if not isinstance(evidence,list) or not evidence or len(evidence)>MAX_MESSAGES: raise ValueError('each extraction group needs 1–64 supporting_messages')
        evidence_by_id={}
        for entry in evidence:
            if not isinstance(entry,dict): raise ValueError('supporting_messages entries must be objects')
            mid=str(entry.get('message_id') or '')
            if not mid or mid not in by_id: raise ValueError(f'evidence references message not in this page: {mid}')
            source=_owner_source(session_id,by_id[mid])
            if not source: raise ValueError(f'evidence source {mid} is not a verified owner-authored user turn')
            excerpt=entry.get('evidence_excerpt')
            if not isinstance(excerpt,str) or not excerpt.strip() or excerpt not in source['excerpt']:
                raise ValueError(f'evidence for {mid} must be a verbatim excerpt of that user message')
            if mid in evidence_by_id: raise ValueError(f'duplicate supporting message ID: {mid}')
            evidence_by_id[mid]=excerpt
        evidence_ids=sorted(evidence_by_id)
        source_key=_source_group_key(session_id,evidence_ids)
        if source_key in local_source_keys or set(evidence_ids).issubset(seen_ids):
            rejected.append({'source_key':source_key,'reason':'already_checkpointed_or_repeated'}); continue
        claims=item.get('claims')
        if not isinstance(claims,list) or not claims or len(claims)>MAX_CLAIMS_PER_SOURCE: raise ValueError(f'{source_key} must have 1–20 extracted claims')
        validated=[]
        for claim in claims:
            if not isinstance(claim,dict) or not isinstance(claim.get('claim'),str) or not claim['claim'].strip() or len(claim['claim'])>2000:
                raise ValueError(f'invalid claim for {source_key}')
            cited=claim.get('evidence_message_ids',evidence_ids)
            if not isinstance(cited,list) or not cited or not set(cited).issubset(evidence_by_id):
                raise ValueError(f'claim citations for {source_key} must identify its verbatim supporting messages')
            validated.append({'claim':claim['claim'].strip(),
                **({'entity_name':claim['entity_name']} if claim.get('entity_name') else {}),
                **({'entity_type':claim['entity_type']} if claim.get('entity_type') else {}),
                **({'occurred_at':claim['occurred_at']} if claim.get('occurred_at') else {})})
        relationships=item.get('relationships',[])
        if not isinstance(relationships,list) or len(relationships)>50: raise ValueError(f'invalid relationships for {source_key}')
        edges=[]
        for edge in relationships:
            if not isinstance(edge,dict): raise ValueError('relationship must be an object')
            cited=edge.get('evidence_message_ids',evidence_ids)
            if not isinstance(cited,list) or not cited or not set(cited).issubset(evidence_by_id):
                raise ValueError(f'relationship citations for {source_key} must identify exact supporting messages')
            clean={k:edge[k] for k in ('from_entity_name','from_entity_type','to_entity_name','to_entity_type','relation') if k in edge}
            if not all(clean.get(k) for k in ('from_entity_name','to_entity_name','relation')): raise ValueError(f'invalid relationship for {source_key}')
            edges.append(clean)
        excerpt='\n\n'.join(f'[OpenClaw message {mid}]\n{evidence_by_id[mid]}' for mid in evidence_ids)
        payload={'source_type':'import','source_key':source_key,'title':'Historical conversation evidence','excerpt':excerpt,'claims':validated}
        if edges: payload['relationships']=edges
        writes.append(payload); local_source_keys.add(source_key)
    next_ids=list(dict.fromkeys(list((checkpoint or {}).get('completed_message_ids',[]))+owner_ids))[-128:]
    last_owner_id=owner_ids[-1] if owner_ids else (checkpoint or {}).get('last_owner_message_id')
    continuation_cursor=history.get('olderCursor' if mode=='historical-backfill' else 'newerCursor')
    has_more=bool(history.get('hasMore') or continuation_cursor or
        (mode=='historical-backfill' and isinstance(history.get('nextOffset'),int)))
    proposal={'session_key':session_key,'session_id':session_id,
        'transcript_session_id':history.get('transcriptSessionId') or history.get('session_uuid') or transcript_session_id,
        'mode':mode,'completed_message_ids':next_ids,
        'last_owner_message_id':last_owner_id,'older_cursor':history.get('olderCursor'),
        'newer_cursor':history.get('newerCursor'),'next_offset':history.get('nextOffset'),
        'has_more':has_more}
    return {'session_key':session_key,'session_id':session_id,'mode':mode,'writes':writes,
        'rejected':rejected,'processed_message_ids':sorted(set(owner_ids)),
        'page_cursor':history.get('olderCursor' if mode=='historical-backfill' else 'newerCursor'),
        'has_more':has_more,'checkpoint_proposal':proposal}


def next_history_request(batch, transcript_session_id=None):
    """Return the next native sessions_history request; it never advances a checkpoint."""
    proposal=batch['checkpoint_proposal']; mode=batch['mode']; key=proposal['session_key']
    common={'sessionKey':key,'limit':MAX_MESSAGES,'conversationOnly':True}
    if mode=='historical-backfill':
        cursor=proposal.get('older_cursor')
        if cursor and proposal.get('has_more'): return {**common,'cursor':cursor}
        offset=proposal.get('next_offset')
        return {**common,'offset':offset} if proposal.get('has_more') and isinstance(offset,int) else None
    cursor=proposal.get('newer_cursor')
    if cursor and proposal.get('has_more'): return {**common,'cursor':cursor}
    sid=transcript_session_id or proposal.get('transcript_session_id')
    anchor=proposal.get('last_owner_message_id')
    if sid and anchor: return {**common,'sessionId':sid,'messageId':anchor}
    return {'sessionKey':key,'requires_session_id_for_message_anchor':True,
        'last_owner_message_id':anchor,'limit':MAX_MESSAGES,'conversationOnly':True}


def commit_checkpoint(batch, acknowledged_source_keys):
    expected={item['source_key'] for item in batch['writes']}
    acknowledged=set(acknowledged_source_keys)
    if expected!=acknowledged: raise ValueError('checkpoint withheld: every claim and relationship write must be acknowledged')
    return batch['checkpoint_proposal']


def call_rpc(url,key,name,params):
    request=urllib.request.Request(url.rstrip('/')+'/rest/v1/rpc/'+name,data=json.dumps(params).encode(),
      headers={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(request,timeout=30) as response: return json.loads(response.read())


def execute_page(batch,rpc=call_rpc,url=None,key=None):
    """RPC writes are individually idempotent; retry the same page after any failure."""
    if rpc is call_rpc and any(item.get('relationships') for item in batch['writes']):
        # The graph RPC is a separate transaction. Check that it is callable
        # before persisting any claims, so an unapplied migration cannot leave
        # sources behind after a PGRST202 failure.
        try:
            call_rpc(url,key,'memory_write_relationships',{
                'p_source_type':'import','p_source_key':'__openclaw_relationship_writer_preflight__','p_relationships':[]})
        except urllib.error.HTTPError as error:
            body=error.read().decode('utf-8','replace')
            if 'relationship source not found' not in body.lower():
                raise RuntimeError('relationship writer preflight failed before claim writes: '+body[:500]) from error
    acknowledged=[]
    for payload in batch['writes']:
        claim_payload={k:v for k,v in payload.items() if k!='relationships'}
        rpc(url,key,'memory_write',{'payload':claim_payload})
        if payload.get('relationships'):
            rpc(url,key,'memory_write_relationships',{'p_source_type':payload['source_type'],
                'p_source_key':payload['source_key'],'p_relationships':payload['relationships']})
        acknowledged.append(payload['source_key'])
    return acknowledged


def _write_private(path, value):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f: json.dump(value,f,indent=2,ensure_ascii=False)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('history',type=Path); parser.add_argument('extractions',type=Path,nargs='?')
    parser.add_argument('--mode',choices=('historical-backfill','daily-incremental'),default='historical-backfill')
    parser.add_argument('--session-id',help='Transcript UUID required for messageId-based incremental history reads')
    parser.add_argument('--checkpoint',type=Path); parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--render-extraction-request',action='store_true',help='write the shared model prompt packet; no writes')
    parser.add_argument('--write',action='store_true',help='execute RPC writes; requires credentials')
    args=parser.parse_args()
    history=json.loads(args.history.read_text())
    if args.render_extraction_request:
        _write_private(args.output,build_extraction_request(history,args.mode)); return
    if not args.extractions: raise SystemExit('extractions JSON required unless --render-extraction-request is set')
    extractions=json.loads(args.extractions.read_text())
    checkpoint=None
    if args.checkpoint:
        saved=json.loads(args.checkpoint.read_text())
        if saved.get('checkpoint_committed') is not True or not isinstance(saved.get('checkpoint'),dict):
            raise SystemExit('checkpoint file has no committed checkpoint; do not advance from a dry-run or failed page')
        checkpoint=saved['checkpoint']
    batch=prepare_page(history,extractions,checkpoint,args.mode,args.session_id)
    result={'batch':batch,'next_history_request':next_history_request(batch,args.session_id),'checkpoint_committed':False}
    if args.write:
        url=os.environ.get('SUPABASE_URL'); key=os.environ.get('SUPABASE_SERVICE_KEY')
        if not url or not key: raise SystemExit('--write requires SUPABASE_URL and SUPABASE_SERVICE_KEY')
        ack=execute_page(batch,url=url,key=key)
        committed=commit_checkpoint(batch,ack); result.update({'checkpoint':committed,'checkpoint_committed':True})
    _write_private(args.output,result)

if __name__=='__main__': main()
