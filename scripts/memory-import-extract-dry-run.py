#!/usr/bin/env python3
"""Render one annotated JSONL turn as a provenance-rich, non-ingestable candidate.

No database client is imported or called. Candidate text must be supplied by a
human reviewer; this script only anchors it to the exact source turn.
"""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path


def text_of(content):
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        return '\n'.join(block.get('text', '') for block in content
                         if isinstance(block, dict) and block.get('type') == 'text').strip()
    return ''


def preview(path: Path, line_number: int, candidate_claim: str, uncertainty: str, label: str) -> dict:
    raw = path.read_bytes()
    file_hash = hashlib.sha256(raw).hexdigest()
    lines = raw.splitlines()
    if line_number < 1 or line_number > len(lines):
        raise ValueError('line number is outside the source file')
    try:
        row = json.loads(lines[line_number - 1])
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError('selected line is not valid JSON') from exc
    message = row.get('message') or {}
    if message.get('role') != 'user':
        raise ValueError('sample must be grounded in a user-authored turn')
    excerpt = text_of(message.get('content'))
    if not excerpt:
        raise ValueError('selected user turn has no text evidence')
    if len(excerpt) > 4000:
        raise ValueError('selected turn exceeds 4000 characters; choose a smaller sample')
    if not candidate_claim.strip() or not uncertainty.strip() or not label.strip():
        raise ValueError('label, candidate claim, and uncertainty are required')
    message_id = str(row.get('id') or '')
    if not message_id:
        raise ValueError('source record has no stable message id')
    stamp = message.get('timestamp')
    occurred_at = datetime.fromtimestamp(stamp / 1000, timezone.utc).isoformat() if isinstance(stamp, (int, float)) and stamp else None
    excerpt_hash = hashlib.sha256(excerpt.encode('utf-8')).hexdigest()
    source_key = f'archive-jsonl:sha256:{file_hash}:message:{message_id}'
    return {
        'mode': 'dry-run-single-sample',
        'sample_label': label,
        'review_status': 'unreviewed-candidate',
        'import_eligible': False,
        'source': {
            'source_type': 'conversation',
            'source_key': source_key,
            'source_uri': path.resolve().as_uri(),
            'line': line_number,
            'message_id': message_id,
            'role': 'user',
            'occurred_at': occurred_at,
            'file_sha256': file_hash,
            'excerpt_sha256': excerpt_hash,
        },
        'candidate': {
            'claim': candidate_claim.strip(),
            'evidence_excerpt': excerpt,
            'uncertainty': uncertainty.strip(),
            'confidence': 'not_assessed',
        },
        'deduplication': {
            'candidate_key': source_key,
            'exact_file_hash_match_means_candidate_for_review_only': True,
            'same_excerpt_hash_means_candidate_for_review_only': True,
            'semantic_deduplication': False,
            'automatic_merge': False,
        },
        'write_payload': None,
        'claims_written': 0,
        'database_writes': 0,
        'limitations': [
            'The candidate claim is human-authored annotation, not machine-extracted fact.',
            'A user question/presupposition does not prove the presupposed event.',
            'The sample is not eligible for ingestion until separately reviewed and approved.',
            'memory_claims has a nullable numeric confidence column, but the current MemoryImport/ingestMemory adapter and memory_write RPC do not accept or write confidence or textual uncertainty; do not drop review fields and pass this candidate to them.',
        ],
    }


def preview_history_message(message: dict, session_key: str, session_id: str,
                            candidate_claim: str, uncertainty: str, label: str) -> dict:
    """Preview one record returned by OpenClaw session history, without exporting a chat.

    The history API's message ID, channel transport ID, timestamp and transcript
    position are retained as provenance. The returned candidate is still never
    eligible for ingestion.
    """
    if message.get('role') != 'user':
        raise ValueError('sample must be a user-authored turn')
    metadata = message.get('__openclaw') or {}
    if metadata.get('senderIsOwner') is not True:
        raise ValueError('sample must have confirmed owner authorship')
    excerpt = text_of(message.get('content'))
    if not excerpt or len(excerpt) > 4000:
        raise ValueError('selected user turn must contain 1–4000 characters of text')
    message_id = metadata.get('id') or message.get('id')
    if not message_id:
        raise ValueError('history record has no stable message id')
    if not session_key.strip() or not session_id.strip():
        raise ValueError('session key and transcript session id are required')
    if not candidate_claim.strip() or not uncertainty.strip() or not label.strip():
        raise ValueError('label, candidate claim, and uncertainty are required')
    transport = metadata.get('transport') or {}
    excerpt_hash = hashlib.sha256(excerpt.encode('utf-8')).hexdigest()
    stamp = message.get('timestamp')
    source_key = f'openclaw-session:{session_id}:message:{message_id}'
    return {
        'mode': 'dry-run-single-sample',
        'sample_label': label,
        'review_status': 'unreviewed-candidate',
        'import_eligible': False,
        'source': {
            'source_type': 'openclaw-session-history',
            'source_key': source_key,
            'session_key': session_key,
            'session_id': session_id,
            'message_id': str(message_id),
            'role': 'user',
            'channel': transport.get('channel'),
            'channel_message_id': transport.get('messageId'),
            'occurred_at': datetime.fromtimestamp(stamp / 1000, timezone.utc).isoformat() if isinstance(stamp, (int, float)) and stamp else None,
            'transcript_source': (metadata.get('transcriptPosition') or {}).get('source'),
            'transcript_position': (metadata.get('transcriptPosition') or {}).get('rawSeq'),
            'excerpt_sha256': excerpt_hash,
        },
        'candidate': {
            'claim': candidate_claim.strip(),
            'evidence_excerpt': excerpt,
            'uncertainty': uncertainty.strip(),
            'confidence': 'not_assessed',
        },
        'deduplication': {
            'candidate_key': source_key,
            'semantic_deduplication': False,
            'automatic_merge': False,
        },
        'write_payload': None,
        'claims_written': 0,
        'database_writes': 0,
        'limitations': [
            'One message only; context from adjacent turns is not included in candidate evidence.',
            'The candidate claim is human-authored annotation, not machine-extracted fact.',
            'The sample is not eligible for ingestion until separately reviewed and approved.',
            'Confidence and uncertainty are not accepted by the current memory writer.',
        ],
    }


def exact_duplicate_review(candidates: list[dict]) -> dict:
    """Group exact source-key and evidence-hash repeats; never discard or merge."""
    from collections import defaultdict
    by_source, by_excerpt = defaultdict(list), defaultdict(list)
    for index, candidate in enumerate(candidates):
        source = candidate.get('source') or {}
        by_source[source.get('source_key')].append(index)
        by_excerpt[source.get('excerpt_sha256')].append(index)
    return {
        'source_key_duplicate_groups': [v for k, v in by_source.items() if k and len(v) > 1],
        'excerpt_hash_duplicate_groups': [v for k, v in by_excerpt.items() if k and len(v) > 1],
        'semantic_matching': False,
        'automatic_merge_or_drop': False,
    }


def approved_memory_write_payload(preview_result: dict, approval: dict) -> dict:
    """Build the existing memory_write RPC shape after a bound human approval.

    Pure function: it does not call Supabase. The final claim must exactly match
    the reviewed preview; changing it requires producing and reviewing a new one.
    """
    if not isinstance(approval, dict) or approval.get('decision') != 'approve':
        raise ValueError('explicit decision=approve is required')
    source = preview_result.get('source') or {}
    candidate = preview_result.get('candidate') or {}
    source_key = source.get('source_key')
    excerpt = candidate.get('evidence_excerpt')
    if not source_key or not excerpt:
        raise ValueError('preview must contain a stable source key and evidence excerpt')
    if approval.get('source_key') != source_key:
        raise ValueError('approval source key does not match the preview')
    digest = hashlib.sha256(excerpt.encode('utf-8')).hexdigest()
    if approval.get('excerpt_sha256') != digest or source.get('excerpt_sha256') != digest:
        raise ValueError('approval evidence hash does not match the preview')
    approved_claim = approval.get('approved_claim')
    if not isinstance(approved_claim, str) or approved_claim.strip() != candidate.get('claim'):
        raise ValueError('approved claim must exactly match the reviewed candidate')
    if len(approved_claim) > 2000 or len(source_key) > 300 or len(excerpt) > 10000:
        raise ValueError('approved payload exceeds the existing memory_write limits')
    occurred_at = source.get('occurred_at')
    if occurred_at and (not isinstance(occurred_at, str) or not occurred_at.endswith(('Z', '+00:00'))):
        raise ValueError('occurred_at must be an ISO timestamp with timezone')
    title = 'Historical message ' + str(source.get('message_id') or source_key)
    if len(title) > 300:
        raise ValueError('source message id makes the existing memory title too long')
    # The RPC persists full verbatim evidence as source excerpt. It has no
    # confidence/uncertainty field; claims must retain necessary qualifications.
    return {
        'source_type': 'import',
        'source_key': source_key,
        'title': title,
        'excerpt': excerpt,
        **({'occurred_at': occurred_at} if occurred_at else {}),
        'claims': [{'claim': approved_claim}],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='one archived JSONL session file')
    parser.add_argument('--line', type=int, required=True, help='1-based JSONL record line')
    parser.add_argument('--label', required=True, help='visible sample-only label')
    parser.add_argument('--claim', required=True, help='human-authored candidate claim; never auto-imported')
    parser.add_argument('--uncertainty', required=True, help='explicit limits/ambiguity')
    parser.add_argument('--output', type=Path, help='write JSON (default stdout)')
    args = parser.parse_args()
    result = json.dumps(preview(args.source, args.line, args.claim, args.uncertainty, args.label), indent=2, ensure_ascii=False) + '\n'
    if args.output:
        args.output.write_text(result, encoding='utf-8')
    else:
        print(result, end='')


if __name__ == '__main__':
    main()
