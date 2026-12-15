"""One-source Gateway history worker; adapters are supplied by the host.

No scheduler or credentials are embedded here. A host fetches native
sessions_history pages, calls its model with the shared extraction packet,
then routes writes through the shared page batch RPC implementation."""
from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Callable, Optional

_BATCH_PATH = Path(__file__).resolve().parents[1] / 'memory-import-history-batch.py'
_spec = importlib.util.spec_from_file_location('memory_import_history_batch', _BATCH_PATH)
_batch = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(_batch)


def run_source(*, session_key: str, mode: str, fetch_page: Callable[[dict], dict],
               extract: Callable[[dict], list], write_batch: Callable[[dict], list],
               load_checkpoint: Callable[[str, str], Optional[dict]],
               save_checkpoint: Callable[[str, str, dict], None],
               transcript_session_id: Optional[str] = None, max_pages: int = 1000) -> dict:
    """Process pages serially; persist a checkpoint only after all writes ack.

    Adapters are host-owned: `fetch_page(request)` maps to sessions_history,
    `extract(packet)` invokes the configured model, and `write_batch(batch)`
    writes claims/edges and returns acknowledged source keys. A raised error
    leaves the last committed checkpoint intact for exact retry.
    """
    if mode not in ('historical-backfill', 'daily-incremental'):
        raise ValueError('unsupported mode')
    if not session_key or max_pages < 1:
        raise ValueError('session_key and positive max_pages required')
    checkpoint = load_checkpoint(session_key, mode)
    pages = writes = 0
    request = {'sessionKey': session_key, 'limit': _batch.MAX_MESSAGES, 'conversationOnly': True}
    if checkpoint:
        if checkpoint.get('session_key') != session_key or checkpoint.get('mode') != mode:
            raise ValueError('checkpoint scope mismatch')
        if mode == 'historical-backfill':
            request = _batch.next_history_request({'checkpoint_proposal': checkpoint, 'mode': mode}) or request
        else:
            request = _batch.next_history_request({'checkpoint_proposal': checkpoint, 'mode': mode}, transcript_session_id)
            if request.get('requires_session_id_for_message_anchor'):
                raise ValueError('incremental history needs transcript session UUID to anchor pagination')
    while pages < max_pages:
        history = fetch_page(request)
        if history.get('sessionKey') != session_key:
            raise ValueError('Gateway returned a different session')
        packet = _batch.build_extraction_request(history, mode)
        extractions = extract(packet)
        batch = _batch.prepare_page(history, extractions, checkpoint, mode, transcript_session_id)
        ack = write_batch(batch)
        committed = _batch.commit_checkpoint(batch, ack)
        request = _batch.next_history_request(batch, transcript_session_id)
        if request is None and batch['has_more']:
            raise RuntimeError('Gateway reports more history but supplied no usable continuation cursor')
        save_checkpoint(session_key, mode, committed)
        checkpoint = committed
        pages += 1
        writes += len(batch['writes'])
        if request is None:
            return {'session_key': session_key, 'mode': mode, 'pages': pages, 'writes': writes, 'complete': True, 'checkpoint': checkpoint}
        if mode == 'daily-incremental' and not batch['has_more']:
            return {'session_key': session_key, 'mode': mode, 'pages': pages, 'writes': writes, 'complete': True, 'checkpoint': checkpoint}
    return {'session_key': session_key, 'mode': mode, 'pages': pages, 'writes': writes, 'complete': False, 'checkpoint': checkpoint, 'next_request': request}
