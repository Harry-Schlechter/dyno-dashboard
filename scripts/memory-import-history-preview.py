#!/usr/bin/env python3
"""Create a private candidate preview from exactly one OpenClaw history message."""
import argparse
import importlib.util
import json
import os
from pathlib import Path

EXTRACTOR = Path(__file__).with_name('memory-import-extract-dry-run.py')
spec = importlib.util.spec_from_file_location('memory_import_extract_dry_run', EXTRACTOR)
extractor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(extractor)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('message', type=Path, help='JSON for one message returned by sessions_history')
    parser.add_argument('--session-key', required=True)
    parser.add_argument('--session-id', required=True)
    parser.add_argument('--claim', required=True, help='human-authored candidate; do not infer from assistant output')
    parser.add_argument('--uncertainty', required=True, help='limits and unresolved context')
    parser.add_argument('--label', required=True, help='sample label')
    parser.add_argument('--output', type=Path, required=True, help='private output path; it will not be overwritten')
    args = parser.parse_args()
    message = json.loads(args.message.read_text(encoding='utf-8'))
    result = extractor.preview_history_message(message, args.session_key, args.session_id,
                                               args.claim, args.uncertainty, args.label)
    output = json.dumps(result, indent=2, ensure_ascii=False) + '\n'
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as stream:
        stream.write(output)


if __name__ == '__main__':
    main()
