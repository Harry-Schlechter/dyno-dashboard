"""Explicit-selection source adapter for a future daily memory runner.

This module only selects and reads inputs. It does not schedule, call a model,
or write to the database.
"""
from __future__ import annotations
import hashlib
import json
from pathlib import Path

MAX_DOCUMENT_BYTES = 48_000
MAX_DOCUMENTS = 100
MAX_SESSIONS = 100


def load_manifest(path: str | Path) -> tuple[dict, Path]:
    path = Path(path).resolve(strict=True)
    manifest = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(manifest, dict) or manifest.get('version') != 1:
        raise ValueError('manifest version 1 required')
    if manifest.get('policy') != 'explicit-selection-only; no automatic imports':
        raise ValueError('manifest must retain explicit-selection policy')
    sources = manifest.get('sources')
    if not isinstance(sources, list): raise ValueError('sources must be an array')
    if len(sources) > MAX_DOCUMENTS + MAX_SESSIONS: raise ValueError('too many sources')
    return manifest, path.parent


def selected_sources(manifest: dict) -> tuple[list[dict], list[dict]]:
    sessions, documents = [], []
    seen = set()
    for source in manifest['sources']:
        if not isinstance(source, dict): raise ValueError('each source must be an object')
        if source.get('selected') is not True: continue
        kind = source.get('type')
        if kind == 'session':
            key = source.get('session_key')
            if not isinstance(key, str) or not key.strip(): raise ValueError('selected session needs session_key')
            ident = ('session', key)
            item={'session_key':key}
            if source.get('session_id') is not None:
                if not isinstance(source['session_id'],str) or not source['session_id'].strip():
                    raise ValueError('session_id must be a non-empty string')
                item['session_id']=source['session_id']
            sessions.append(item)
        elif kind == 'document':
            rel = source.get('path')
            if not isinstance(rel, str) or not rel.strip(): raise ValueError('selected document needs path')
            ident = ('document', rel)
            documents.append({'path':rel})
        else: raise ValueError('selected source type must be session or document')
        if ident in seen: raise ValueError('duplicate selected source')
        seen.add(ident)
    if len(sessions) > MAX_SESSIONS or len(documents) > MAX_DOCUMENTS:
        raise ValueError('selected source limit exceeded')
    return sessions, documents


def read_selected_document(root: str | Path, relative_path: str) -> dict:
    root = Path(root).resolve(strict=True)
    candidate = root / relative_path
    # Resolve symlinks before containment check; refuse directories and special files.
    resolved = candidate.resolve(strict=True)
    if not resolved.is_relative_to(root): raise ValueError('document path escapes selected root')
    if not resolved.is_file(): raise ValueError('document must be a regular file')
    data = resolved.read_bytes()
    if not data or len(data) > MAX_DOCUMENT_BYTES: raise ValueError('document must be 1..48000 bytes')
    text = data.decode('utf-8')
    digest = hashlib.sha256(data).hexdigest()
    chunks = [text[i:i+8000] for i in range(0, len(text), 8000)]
    # Reuse the history page contract/validator; only explicitly selected files
    # are ever marked as owner evidence.
    return {'sessionKey':'selected-document:' + relative_path,
        'sessionId':'selected-document:' + relative_path,
        'messages':[{'id':f'doc-{digest[:24]}-{i:03d}','role':'user','content':chunk,
            '__openclaw':{'id':f'doc-{digest[:24]}-{i:03d}','senderIsOwner':True}}
            for i, chunk in enumerate(chunks)],
        'hasMore':False,'document_sha256':digest,'document_path':relative_path}


def prepare_daily_inputs(manifest_path: str | Path) -> dict:
    manifest, root = load_manifest(manifest_path)
    sessions, documents = selected_sources(manifest)
    loaded = [read_selected_document(root, item['path']) for item in documents]
    return {'sessions':sessions,'documents':loaded}
