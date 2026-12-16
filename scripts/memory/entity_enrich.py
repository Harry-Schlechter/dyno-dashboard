"""Entity/relationship enrichment for claims that predate the graph schema or
were written without entity extraction (memory_write only requires a claim
string; entity_name/entity_type/relationships are caller-optional extras).

Finds active claims with zero memory_claim_entities links, asks a small fast
model (Groq, openai/gpt-oss-20b) to extract entities and relationships from
each claim's own text -- the claim is already validated, source-backed memory,
so no new evidence citation is required, unlike the conversation-history
extraction contract in extraction-contract.json. Writes through the existing
memory_link_claim_entities / memory_write_relationships RPCs; never inserts
claims or sources directly.

Intended to run on a schedule (cron), same pattern as embed_sync.py.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from embed_common import load_env, rpc  # noqa: E402

ENTITY_TYPES = ['person', 'place', 'organization', 'project', 'account', 'event', 'topic', 'trip', 'thing']
RELATION_TYPES = [
    'attended', 'attended_by', 'child_of', 'colleague_of', 'contains', 'employs', 'friend_of',
    'has_member', 'has_part', 'has_student', 'home_of', 'interest_of', 'interested_in', 'knows',
    'lives_in', 'located_in', 'manages', 'member_of', 'mentee_of', 'mentor_of', 'organized',
    'organized_by', 'owned_by', 'owns', 'parent_of', 'part_of', 'partner_of', 'related_to',
    'relative_of', 'reports_to', 'sibling_of', 'spouse_of', 'studied_at', 'supported_by',
    'supports', 'travels_to', 'used_by', 'uses', 'visited_by', 'works_at',
]
BATCH_SIZE = 25
GROQ_MODEL = 'openai/gpt-oss-20b'
GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'

SYSTEM_PROMPT = f"""You extract entities and relationships from a single already-verified memory claim.
The claim text is the evidence itself; do not ask for more context.
Entity types, pick the closest: {', '.join(ENTITY_TYPES)}.
Relation types, pick the closest, or omit the edge if none fits: {', '.join(RELATION_TYPES)}.
Return strict JSON only, matching this shape, with no prose:
{{"entities": [{{"name": "exact name as it appears", "type": "one of the entity types", "role": "subject|object|mentioned"}}],
  "relationships": [{{"from_entity_name": "...", "to_entity_name": "...", "relation": "one of the relation types"}}]}}
Rules:
- "subject" is the claim's main actor/topic (at most one). "object" is a secondary party directly acted on. Everything else is "mentioned".
- Only extract named, specific entities: people, places, organizations, named projects/accounts/events/trips. Do not extract generic noun phrases (e.g. "his current job", "a note", "the meeting") as entities unless they have a proper name.
- Only extract relationships with clear textual support in the claim; do not infer.
- Entity names must match how they appear in the claim (e.g. "Sydney", not "Sydney Gilmore", unless the full name is what's written).
- If the claim has no extractable entities, return {{"entities": [], "relationships": []}}.
"""


def call_groq(claim_text, api_key):
    payload = {
        'model': GROQ_MODEL,
        'messages': [
            {'role': 'system', 'content': SYSTEM_PROMPT},
            {'role': 'user', 'content': claim_text},
        ],
        'temperature': 0,
        'response_format': {'type': 'json_object'},
    }
    req = urllib.request.Request(
        GROQ_URL, data=json.dumps(payload).encode(), method='POST',
        # Default urllib User-Agent trips Groq's Cloudflare bot filter (HTTP 403, cf error 1010).
        headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json', 'User-Agent': 'curl/8.7.1'},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.load(resp)
    except urllib.error.HTTPError as exc:
        # Groq's own JSON-mode validator rejects a response before returning content
        # when the model has nothing to extract (e.g. a claim with no named entities)
        # and emits malformed/empty JSON. Treat that one case as "nothing found",
        # not a hard failure -- every other HTTP error still propagates.
        raw = exc.read()
        error_body = json.loads(raw.decode()) if raw else {}
        if exc.code == 400 and error_body.get('error', {}).get('code') == 'json_validate_failed':
            return {'entities': [], 'relationships': []}
        raise
    content = body['choices'][0]['message']['content']
    return json.loads(content)


def fetch_unlinked_claims(limit=BATCH_SIZE):
    return rpc('memory_claims_missing_entity_links', {'p_limit': limit})


def main():
    load_env()
    api_key = os.environ.get('GROQ_API_KEY')
    if not api_key:
        print('GROQ_API_KEY not set; nothing to do.', flush=True)
        return

    claims = fetch_unlinked_claims()
    if not claims:
        print('No unlinked claims found.', flush=True)
        return

    linked, failed = 0, 0
    for claim in claims:
        claim_id, claim_text = claim['id'], claim['claim']
        source_type, source_key = claim['source_type'], claim['source_key']
        try:
            extraction = call_groq(claim_text, api_key)
            entities = extraction.get('entities') or []
            relationships = extraction.get('relationships') or []
            valid_entities = [
                {'name': e['name'].strip(), 'type': e.get('type') if e.get('type') in ENTITY_TYPES else None,
                 'role': e.get('role') if e.get('role') in ('subject', 'object', 'mentioned') else 'mentioned'}
                for e in entities if e.get('name') and e['name'].strip()
            ][:20]
            if valid_entities:
                rpc('memory_link_claim_entities', {'p_claim_id': claim_id, 'p_entities': valid_entities})
            # Reuse the claim's own source rather than inventing one: memory_write_relationships
            # requires an existing memory_sources row keyed by (source_type, source_key).
            valid_edges = [
                {'from_entity_name': r['from_entity_name'].strip(), 'to_entity_name': r['to_entity_name'].strip(),
                 'relation': r['relation'], 'relation_type': r['relation']}
                for r in relationships
                if r.get('from_entity_name') and r.get('to_entity_name') and r.get('relation') in RELATION_TYPES
                and r['from_entity_name'].strip().lower() != r['to_entity_name'].strip().lower()
            ][:50]
            if valid_edges:
                rpc('memory_write_relationships', {
                    'p_source_type': source_type, 'p_source_key': source_key, 'p_relationships': valid_edges,
                })
            # Mark checked even with zero links found -- a claim with genuinely no
            # extractable entities (e.g. a meta-observation with no named parties)
            # must not keep re-appearing in memory_claims_missing_entity_links and
            # re-billing Groq for the same answer every run.
            rpc('memory_mark_entity_enrichment_checked', {'p_claim_id': claim_id})
            linked += 1
            print(f'{claim_id}: linked {len(valid_entities)} entities, {len(valid_edges)} relationships', flush=True)
        except (urllib.error.HTTPError, json.JSONDecodeError, KeyError, RuntimeError) as exc:
            failed += 1
            print(f'{claim_id}: FAILED - {exc}', flush=True)
        time.sleep(2.0)  # Groq free tier: 100 req/min cap observed firing well before that; stay well under it

    print(f'Done. {linked} claims enriched, {failed} failed.', flush=True)


if __name__ == '__main__':
    main()
