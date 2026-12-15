#!/usr/bin/env python3
"""Turn one explicitly approved candidate into a memory_write payload file.

This command is local-only: it never connects to Supabase. Evidence-bearing
payloads are not printed to stdout; --output is required.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path

EXTRACTOR = Path(__file__).with_name('memory-import-extract-dry-run.py')
spec = importlib.util.spec_from_file_location('memory_import_extract_dry_run', EXTRACTOR)
extractor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extractor)


def build_payload(preview_path: Path, approval_path: Path) -> dict:
    preview = json.loads(preview_path.read_text(encoding='utf-8'))
    approval = json.loads(approval_path.read_text(encoding='utf-8'))
    return extractor.approved_memory_write_payload(preview, approval)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('preview', type=Path, help='one provenance-rich candidate preview JSON')
    parser.add_argument('--approval', type=Path, required=True, help='review JSON bound to source_key and excerpt_sha256')
    parser.add_argument('--output', type=Path, required=True, help='private path for RPC payload JSON; never sent to database')
    args = parser.parse_args()
    payload = json.dumps(build_payload(args.preview, args.approval), indent=2, ensure_ascii=False) + '\n'
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as stream:
        stream.write(payload)


if __name__ == '__main__':
    main()
