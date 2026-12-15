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
