"""Offline-testable daily orchestration; host ports are injected explicitly.

This does not activate OpenClaw cron. Callbacks supplied by the Gateway host
map to native sessions_history, the configured model, and memory RPC writes.
"""
from __future__ import annotations
import hashlib
import importlib.util
import json
import os
from pathlib import Path
from typing import Callable

_SOURCE_PATH = Path(__file__).with_name('daily_sources.py')
_source_spec = importlib.util.spec_from_file_location('daily_sources', _SOURCE_PATH)
_source_module = importlib.util.module_from_spec(_source_spec); assert _source_spec and _source_spec.loader; _source_spec.loader.exec_module(_source_module)
prepare_daily_inputs = _source_module.prepare_daily_inputs
_WORKER_PATH = Path(__file__).with_name('gateway_worker.py')
_spec = importlib.util.spec_from_file_location('gateway_worker', _WORKER_PATH)
_worker = importlib.util.module_from_spec(_spec); assert _spec and _spec.loader; _spec.loader.exec_module(_worker)

ET_TIMEZONE = 'America/New_York'

class FileCheckpointStore:
    """Atomic, private JSON checkpoints partitioned by source and mode."""
    def __init__(self, directory: str | Path):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(self.directory, 0o700)

    def _path(self, session_key: str, mode: str) -> Path:
        digest=hashlib.sha256((mode + '\0' + session_key).encode()).hexdigest()
        return self.directory / (digest + '.json')

    def load(self, session_key: str, mode: str):
        path=self._path(session_key,mode)
        if not path.exists(): return None
        value=json.loads(path.read_text(encoding='utf-8'))
        if value.get('session_key') != session_key or value.get('mode') != mode:
            raise ValueError('checkpoint scope mismatch')
        return value

    def save(self, session_key: str, mode: str, checkpoint: dict):
        if checkpoint.get('session_key') != session_key or checkpoint.get('mode') != mode:
            raise ValueError('refusing out-of-scope checkpoint')
        target=self._path(session_key,mode)
        temporary=target.with_suffix('.tmp')
        fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
        with os.fdopen(fd,'w',encoding='utf-8') as stream:
            json.dump(checkpoint,stream,ensure_ascii=False); stream.flush(); os.fsync(stream.fileno())
        os.replace(temporary,target); os.chmod(target,0o600)


def schedule_spec(cron_expression: str) -> dict:
    """Return an unactivated native cron declaration; no schedule is guessed."""
    if not isinstance(cron_expression,str) or len(cron_expression.split()) not in (5,6):
        raise ValueError('supply an explicit five- or six-field cron expression')
    return {'name':'second-brain-daily-review','cron':cron_expression,'tz':ET_TIMEZONE,
        'payload_kind':'agentTurn','disabled':True}


def run_daily(*, manifest_path: str | Path, fetch_history: Callable[[dict],dict],
              extract: Callable[[dict],list], write_batch: Callable[[dict],list],
              checkpoint_store: FileCheckpointStore, max_pages_per_source: int = 20) -> dict:
    """Run selected sessions and documents serially, checkpointing on full ack.

    `fetch_history` is called only for explicitly selected session sources.
    The injected extractor sees the shared validated extraction packet. The
    writer returns acknowledged source keys; partial acknowledgement raises
    before checkpoint advancement. No tools, DB credentials or schedule are
    discovered implicitly.
    """
    if max_pages_per_source < 1: raise ValueError('max_pages_per_source must be positive')
    selected=prepare_daily_inputs(manifest_path)
    results=[]
    for source in selected['sessions']:
        key=source['session_key']
        def fetch(request, _key=key):
            page=fetch_history(request)
            if page.get('sessionKey') != _key: raise ValueError('history response session key mismatch')
            return page
        result=_worker.run_source(session_key=key,mode='daily-incremental',
            fetch_page=fetch,extract=extract,write_batch=write_batch,
            load_checkpoint=checkpoint_store.load,save_checkpoint=checkpoint_store.save,
            transcript_session_id=source.get('session_id'),max_pages=max_pages_per_source)
        results.append({'source_type':'session',**result})
    for document in selected['documents']:
        key=document['sessionKey']
        def fetch_document(_request, _document=document): return _document
        result=_worker.run_source(session_key=key,mode='daily-incremental',
            fetch_page=fetch_document,extract=extract,write_batch=write_batch,
            load_checkpoint=checkpoint_store.load,save_checkpoint=checkpoint_store.save,
            transcript_session_id=document['sessionId'],max_pages=1)
        results.append({'source_type':'document','path':document['document_path'],**result})
    return {'mode':'daily-incremental','sources':results,
        'complete':all(item['complete'] for item in results)}
