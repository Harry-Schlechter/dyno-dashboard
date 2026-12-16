#!/usr/bin/env python3
"""Inventory a conversation archive without extracting or importing content.

Reports source locators, byte hashes, and exact-byte duplicate candidates only.
It never prints transcript text or connects to a database.
"""
import argparse
import hashlib
import json
from pathlib import Path


def inventory(root: Path) -> dict:
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError('archive root must be a directory')
    files = []
    for path in sorted(root.rglob('*')):
        if path.is_symlink() or not path.is_file():
            continue
        digest = hashlib.sha256()
        size = 0
        with path.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                size += len(chunk)
                digest.update(chunk)
        rel = path.relative_to(root).as_posix()
        files.append({
            'source_key': 'archive-file:' + rel,
            'source_uri': path.as_uri(),
            'relative_path': rel,
            'size_bytes': size,
            'sha256': digest.hexdigest(),
            'duplicate_candidate': False,
        })
    by_hash = {}
    for item in files:
        by_hash.setdefault(item['sha256'], []).append(item)
    groups = []
    for digest, entries in by_hash.items():
        if len(entries) > 1:
            for item in entries:
                item['duplicate_candidate'] = True
            groups.append({'sha256': digest, 'source_keys': [e['source_key'] for e in entries]})
    return {
        'mode': 'dry-run-inventory-only',
        'archive_root': str(root),
        'files_examined': len(files),
        'exact_duplicate_groups': len(groups),
        'duplicate_candidates': sum(len(g['source_keys']) for g in groups),
        'claims_extracted': 0,
        'database_writes': 0,
        'files': files,
        'exact_duplicate_groups_detail': groups,
        'limitations': [
            'Exact byte equality only; no semantic or transcript-level deduplication.',
            'No transcript text is emitted, parsed into claims, or imported.',
            'File-level provenance does not establish archive completeness or permission to ingest.',
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, help='archive directory to inventory')
    parser.add_argument('--output', type=Path, help='write JSON report (default: stdout)')
    args = parser.parse_args()
    report = json.dumps(inventory(args.archive), indent=2, ensure_ascii=False) + '\n'
    if args.output:
        args.output.write_text(report, encoding='utf-8')
    else:
        print(report, end='')


if __name__ == '__main__':
    main()
