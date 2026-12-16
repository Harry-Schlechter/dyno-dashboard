import { createHash } from 'crypto';
import { mkdir, open, readFile, rename, rm } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';
import extractionContract from './extraction-contract.json';
import { createMemoryWriteTool, MemoryWriter } from './tools';

export type HistoryRequest = { sessionKey: string; limit: number; conversationOnly: true; cursor?: string; offset?: number; messageId?: string; sessionId?: string };
export type Checkpoint = { session_key: string; mode: string; session_id?: string; [key: string]: unknown };
export type PreparedPage = { writes: Array<Record<string, any>>; checkpoint_proposal: Checkpoint; has_more?: boolean; [key: string]: unknown };
const MAX_HISTORY_PAGE_BYTES = 64 * 1024;

export type GatewayTurnPorts = {
  /** Must be bound to the admitted native sessions_history tool for this turn. */
  readHistory: (request: HistoryRequest) => Promise<any>;
  /** Must be bound to OpenClaw's host-owned model completion capability. */
  complete: (packet: unknown) => Promise<string>;
  /** Shared policy/format adapter; typically calls prepare_page from the history batch contract. */
  preparePage: (history: any, extractions: unknown, checkpoint: Checkpoint | undefined, mode: string) => Promise<PreparedPage> | PreparedPage;
  /** Only acknowledges source keys after every associated RPC succeeds. */
  writeBatch: (batch: PreparedPage) => Promise<string[]>;
  loadCheckpoint: (sessionKey: string, mode: string) => Promise<Checkpoint | undefined>;
  saveCheckpoint: (sessionKey: string, mode: string, checkpoint: Checkpoint) => Promise<void>;
};

/** Bind documented host APIs; the current agent-turn must supply its native history tool. */
export function bindOpenClawAgentTurn(input: {
  sessionsHistory: (request: HistoryRequest) => Promise<any>;
  runtimeLlm: { complete: (request: any) => Promise<{ text?: string; stopReason?: string }> };
  preparePage: GatewayTurnPorts['preparePage'];
  writeBatch: GatewayTurnPorts['writeBatch'];
  loadCheckpoint: GatewayTurnPorts['loadCheckpoint'];
  saveCheckpoint: GatewayTurnPorts['saveCheckpoint'];
}): GatewayTurnPorts {
  return {
    readHistory: input.sessionsHistory,
    complete: async (packet) => {
      const result = await input.runtimeLlm.complete({
        purpose: 'dyno.memory.history-extraction',
        messages: [{ role: 'user', content: JSON.stringify({
          instructions: extractionContract.shared_rules,
          output_contract: extractionContract.history_output_contract,
          packet,
        }) }],
        maxTokens: 3000,
        temperature: 0,
      });
      if (!result || result.stopReason === 'error' || typeof result.text !== 'string' || !result.text.trim()) throw new Error('host model completion failed or returned no text');
      return result.text;
    },
    preparePage: input.preparePage,
    writeBatch: input.writeBatch,
    loadCheckpoint: input.loadCheckpoint,
    saveCheckpoint: input.saveCheckpoint,
  };
}

const messageText = (content: any): string => typeof content === 'string' ? content : Array.isArray(content) ? content.filter((part) => part?.type === 'text' && typeof part.text === 'string').map((part) => part.text).join('\n') : '';
const messageMetadata = (message: any) => message?.__openclaw ?? message?.metadata ?? {};

/** Shared evidence/source-key checks aligned with the history-batch CLI contract. */
export function prepareGatewayHistoryPage(history: any, extractions: any, checkpoint: Checkpoint | undefined, mode: string, transcriptSessionId?: string): PreparedPage {
  if (!Array.isArray(history?.messages) || history.messages.length > 64 || history.truncated || history.contentTruncated || history.droppedMessages) throw new Error('history page incomplete or over bound');
  if (Buffer.byteLength(JSON.stringify(history), 'utf8') > MAX_HISTORY_PAGE_BYTES) throw new Error('history page exceeds 64 KiB bound');
  const sessionKey = history.sessionKey;
  if (!sessionKey || !Array.isArray(extractions)) throw new Error('history session and extraction array required');
  if (checkpoint && (checkpoint.session_key !== sessionKey || checkpoint.mode !== mode)) throw new Error('checkpoint scope mismatch');
  const sessionId = history.sessionId ?? history.session_id ?? sessionKey;
  if (checkpoint?.session_id && checkpoint.session_id !== sessionId) throw new Error('checkpoint transcript scope mismatch');
  const byId = new Map<string, any>();
  const owners: string[] = [];
  for (const message of history.messages) {
    const id = String(messageMetadata(message).id ?? message.id ?? '');
    if (!id) continue;
    byId.set(id, message);
    if (message.role === 'user' && messageMetadata(message).senderIsOwner === true && messageText(message.content).trim()) owners.push(id);
  }
  const previousIds: string[] = checkpoint && Array.isArray(checkpoint.completed_message_ids) ? checkpoint.completed_message_ids as string[] : [];
  const seen = new Set(previousIds);
  const writes: Array<Record<string, any>> = [];
  const rejected: Array<Record<string, string>> = [];
  const localKeys = new Set<string>();
  for (const item of extractions) {
    if (!item || !Array.isArray(item.supporting_messages) || item.supporting_messages.length < 1 || item.supporting_messages.length > 64 || !Array.isArray(item.claims) || item.claims.length < 1 || item.claims.length > 20) throw new Error('invalid extraction evidence or claims');
    const evidence: Record<string, string> = {};
    for (const entry of item.supporting_messages) {
      const id = String(entry?.message_id ?? '');
      const msg = byId.get(id);
      const quote = entry?.evidence_excerpt;
      if (!msg || msg.role !== 'user' || messageMetadata(msg).senderIsOwner !== true || typeof quote !== 'string' || !quote.trim() || !messageText(msg.content).includes(quote)) throw new Error(`unverified owner evidence: ${id}`);
      if (evidence[id]) throw new Error(`duplicate evidence ID: ${id}`);
      evidence[id] = quote;
    }
    const ids = Object.keys(evidence).sort();
    const sourceKey = `openclaw-session:${sessionId}:evidence:${createHash('sha256').update(ids.join('\0')).digest('hex').slice(0, 32)}`;
    if (localKeys.has(sourceKey) || ids.every((id) => seen.has(id))) { rejected.push({ source_key: sourceKey, reason: 'already_checkpointed_or_repeated' }); continue; }
    const claims = item.claims.map((claim: any) => {
      if (!claim || typeof claim.claim !== 'string' || !claim.claim.trim() || claim.claim.length > 2000) throw new Error(`invalid claim for ${sourceKey}`);
      const cited = claim.evidence_message_ids ?? ids;
      if (!Array.isArray(cited) || !cited.length || cited.some((id: string) => !evidence[id])) throw new Error(`claim citation mismatch for ${sourceKey}`);
      return { claim: claim.claim.trim(), ...(claim.entity_name ? { entity_name: claim.entity_name } : {}), ...(claim.entity_type ? { entity_type: claim.entity_type } : {}), ...(claim.occurred_at ? { occurred_at: claim.occurred_at } : {}) };
    });
    const edges = (item.relationships ?? []).map((edge: any) => {
      const cited = edge?.evidence_message_ids ?? ids;
      if (!Array.isArray(cited) || !cited.length || cited.some((id: string) => !evidence[id]) || !edge.from_entity_name || !edge.to_entity_name || !edge.relation) throw new Error(`invalid relationship evidence for ${sourceKey}`);
      return { from_entity_name: edge.from_entity_name, ...(edge.from_entity_type ? { from_entity_type: edge.from_entity_type } : {}), to_entity_name: edge.to_entity_name, ...(edge.to_entity_type ? { to_entity_type: edge.to_entity_type } : {}), relation: edge.relation };
    });
    writes.push({ source_type: 'import', source_key: sourceKey, title: 'Historical conversation evidence', excerpt: ids.map((id) => `[OpenClaw message ${id}]\n${evidence[id]}`).join('\n\n'), claims, ...(edges.length ? { relationships: edges } : {}) });
    localKeys.add(sourceKey);
  }
  const completed = [...new Set([...previousIds, ...owners])].slice(-128);
  const resolvedTranscriptSessionId = history.transcriptSessionId ?? history.session_uuid ?? transcriptSessionId ?? checkpoint?.transcript_session_id;
  if (checkpoint?.transcript_session_id && resolvedTranscriptSessionId !== checkpoint.transcript_session_id) throw new Error('checkpoint transcript UUID mismatch');
  const proposal: Checkpoint = { session_key: sessionKey, session_id: sessionId, mode, completed_message_ids: completed, last_owner_message_id: owners[owners.length - 1] ?? checkpoint?.last_owner_message_id, older_cursor: history.olderCursor, newer_cursor: history.newerCursor, next_offset: history.nextOffset, has_more: Boolean(history.hasMore), ...(resolvedTranscriptSessionId ? { transcript_session_id: resolvedTranscriptSessionId } : {}) };
  return { session_key: sessionKey, session_id: sessionId, mode, writes, rejected, has_more: Boolean(history.hasMore), checkpoint_proposal: proposal };
}

/** Existing RPC writer adapter; checks graph RPC availability before any page claims. */
export function bindMemoryRpcWriter(writer: MemoryWriter, beforeEffect: () => void = () => {}) {
  const validatedWrite = createMemoryWriteTool(writer);
  return async (batch: PreparedPage): Promise<string[]> => {
    const hasEdges = batch.writes.some((write) => Array.isArray(write.relationships) && write.relationships.length > 0);
    if (hasEdges) {
      if (!writer.preflightRelationships || !writer.writeRelationships) throw new Error('relationship writer cannot be preflighted');
      beforeEffect();
      await writer.preflightRelationships();
    }
    const ack: string[] = [];
    for (const write of batch.writes) {
      const { relationships, ...claimPayload } = write;
      beforeEffect();
      await validatedWrite.memory_write(claimPayload);
      if (relationships?.length) { beforeEffect(); await writer.writeRelationships!('import', write.source_key, relationships); }
      ack.push(write.source_key);
    }
    return ack;
  };
}

const safeMode = (mode: string) => {
  if (!['historical-backfill', 'daily-incremental'].includes(mode)) throw new Error('unsupported history mode');
};

/** One bounded agent-turn page. Checkpoint advances only after all writes ack. */
export async function runGatewayAgentTurn(input: { sessionKey: string; mode: string; ports: GatewayTurnPorts; limit?: number; transcriptSessionId?: string; dryRun?: boolean }) {
  const { sessionKey, mode, ports } = input;
  safeMode(mode);
  const limit = input.limit ?? 32;
  if (!sessionKey || !Number.isInteger(limit) || limit < 1 || limit > 64) throw new Error('sessionKey and history limit 1..64 required');
  const checkpoint = await ports.loadCheckpoint(sessionKey, mode);
  if (checkpoint && (checkpoint.session_key !== sessionKey || checkpoint.mode !== mode)) throw new Error('checkpoint scope mismatch');
  let request: HistoryRequest = { sessionKey, limit, conversationOnly: true };
  if (checkpoint) {
    if (mode === 'historical-backfill' && typeof checkpoint.older_cursor === 'string') request.cursor = checkpoint.older_cursor;
    else if (mode === 'daily-incremental' && typeof checkpoint.newer_cursor === 'string') request.cursor = checkpoint.newer_cursor;
    else if (mode === 'daily-incremental') {
      const anchor = checkpoint.last_owner_message_id;
      const sid = input.transcriptSessionId ?? checkpoint.transcript_session_id;
      if (typeof anchor !== 'string' || typeof sid !== 'string') throw new Error('daily incremental needs transcript session ID and last owner message anchor');
      request.messageId = anchor; request.sessionId = sid;
    } else if (typeof checkpoint.next_offset === 'number') request.offset = checkpoint.next_offset;
  }
  const history = await ports.readHistory(request);
  if (!history || history.sessionKey !== sessionKey) throw new Error('native history response has wrong session scope');
  if (history.truncated || history.contentTruncated || history.droppedMessages || !Array.isArray(history.messages) || history.messages.length > limit) throw new Error('native history page incomplete or over bound; refusing extraction');
  if (Buffer.byteLength(JSON.stringify(history), 'utf8') > MAX_HISTORY_PAGE_BYTES) throw new Error('native history page exceeds 64 KiB bound; refusing extraction');
  const packet = { mode, session_key: sessionKey, history };
  const generated = await ports.complete(packet);
  let extractions: unknown;
  try { extractions = JSON.parse(generated); } catch { throw new Error('model output was not valid JSON; checkpoint unchanged'); }
  const batch = await ports.preparePage(history, extractions, checkpoint, mode);
  if (batch.checkpoint_proposal.session_key !== sessionKey || batch.checkpoint_proposal.mode !== mode) throw new Error('prepared checkpoint scope mismatch');
  if (input.dryRun === true) return { session_key: sessionKey, mode, messages: history.messages.length, writes: batch.writes.length, source_keys: batch.writes.map((write) => write.source_key), has_more: Boolean(batch.has_more), checkpoint_saved: false, dry_run: true, next_request: null };
  const acknowledged = await ports.writeBatch(batch);
  const expected = new Set((batch.writes || []).map((write) => write.source_key));
  const ack = new Set(acknowledged);
  if (expected.size !== ack.size || [...expected].some((key) => !ack.has(key))) throw new Error('checkpoint withheld: missing or unexpected write acknowledgements');
  await ports.saveCheckpoint(sessionKey, mode, batch.checkpoint_proposal);
  return { session_key: sessionKey, mode, messages: history.messages.length, writes: expected.size, has_more: Boolean(batch.has_more), checkpoint_saved: true, next_request: batch.has_more ? requestFor(batch.checkpoint_proposal, sessionKey, mode, limit, input.transcriptSessionId) : null };
}

/**
 * Bridge an agent-supplied native sessions_history page through host inference.
 * This is intentionally dry-run-only and has no database/checkpoint adapter.
 */
export async function runGatewayHistoryDryRun(input: { historyPage: any; mode: string; runtimeLlm: { complete: (request: any) => Promise<{ text?: string; stopReason?: string }> }; limit?: number }) {
  const page = input.historyPage;
  if (!page || typeof page.sessionKey !== 'string' || !page.sessionKey) throw new Error('native sessions_history page required');
  if (Buffer.byteLength(JSON.stringify(page), 'utf8') > MAX_HISTORY_PAGE_BYTES) throw new Error('native history page exceeds 64 KiB bound');
  const ports = bindOpenClawAgentTurn({
    sessionsHistory: async (request) => {
      if (request.sessionKey !== page.sessionKey) throw new Error('history page session scope mismatch');
      return page;
    },
    runtimeLlm: input.runtimeLlm,
    preparePage: prepareGatewayHistoryPage,
    writeBatch: async () => { throw new Error('dry-run must not write to the database'); },
    loadCheckpoint: async () => undefined,
    saveCheckpoint: async () => { throw new Error('dry-run must not save a checkpoint'); },
  });
  return runGatewayAgentTurn({ sessionKey: page.sessionKey, mode: input.mode, ports, limit: input.limit, dryRun: true });
}

function requestFor(checkpoint: Checkpoint, sessionKey: string, mode: string, limit: number, transcriptSessionId?: string): HistoryRequest {
  const req: HistoryRequest = { sessionKey, limit, conversationOnly: true };
  const cursor = mode === 'historical-backfill' ? checkpoint.older_cursor : checkpoint.newer_cursor;
  if (typeof cursor === 'string') req.cursor = cursor;
  else if (mode === 'historical-backfill' && typeof checkpoint.next_offset === 'number') req.offset = checkpoint.next_offset;
  else if (mode === 'daily-incremental') {
    const anchor = checkpoint.last_owner_message_id;
    const sid = transcriptSessionId ?? checkpoint.transcript_session_id;
    if (typeof anchor === 'string' && typeof sid === 'string') { req.messageId = anchor; req.sessionId = sid; }
  }
  return req;
}

function sameHistoryRequest(actual: unknown, expected: HistoryRequest): boolean {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
  const keys = Object.keys(actual as Record<string, unknown>).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (JSON.stringify(keys) !== JSON.stringify(expectedKeys)) return false;
  return expectedKeys.every((key) => (actual as Record<string, unknown>)[key] === (expected as Record<string, unknown>)[key]);
}

/** Resolve the next native sessions_history call from a source-scoped checkpoint. */
export async function resolveGatewayHistoryRequest(input: {
  sessionKey: string; mode: string; limit?: number; transcriptSessionId: string;
  loadCheckpoint: (sessionKey: string, mode: string) => Promise<Checkpoint | undefined>;
}) {
  safeMode(input.mode);
  const limit = input.limit ?? 64;
  if (!Number.isInteger(limit) || limit < 1 || limit > 64) throw new Error('history limit must be 1..64');
  if (!input.sessionKey || !input.transcriptSessionId) throw new Error('session key and approved transcript UUID required');
  const checkpoint = await input.loadCheckpoint(input.sessionKey, input.mode);
  if (checkpoint && (checkpoint.session_key !== input.sessionKey || checkpoint.mode !== input.mode)) throw new Error('checkpoint scope mismatch');
  if (checkpoint?.transcript_session_id && checkpoint.transcript_session_id !== input.transcriptSessionId) throw new Error('approved transcript UUID differs from checkpoint');
  if (input.mode === 'historical-backfill' && checkpoint && checkpoint.has_more === false) return { complete: true, request: null, checkpoint };
  const request = checkpoint
    ? requestFor(checkpoint, input.sessionKey, input.mode, limit, input.transcriptSessionId)
    : { sessionKey: input.sessionKey, limit, conversationOnly: true as const };
  if (input.mode === 'daily-incremental' && checkpoint && !request.cursor && (!request.messageId || !request.sessionId)) {
    throw new Error('daily incremental needs a transcript UUID and last-owner-message anchor');
  }
  if (input.mode === 'historical-backfill' && checkpoint?.has_more && !request.cursor && request.offset === undefined) {
    throw new Error('backfill checkpoint has more history but no usable continuation');
  }
  return { complete: false, request, checkpoint };
}

/**
 * Process one page already fetched by the admitted agent through native
 * `sessions_history`. The current model supplies extraction JSON; this function
 * validates it, writes via the bound database adapter, then advances the
 * private checkpoint only after exact acknowledgements.
 */
export async function processGatewayHistoryPage(input: {
  historyPage: any; historyRequest: HistoryRequest; extractions: unknown; mode: string;
  approvedSources: Array<{ sessionKey: string; sessionId: string }>; limit?: number; dryRun?: boolean;
  assertCurrent: () => void; beforeEffect: () => void;
  loadCheckpoint: (sessionKey: string, mode: string) => Promise<Checkpoint | undefined>;
  saveCheckpoint: (sessionKey: string, mode: string, checkpoint: Checkpoint) => Promise<void>;
  writeBatch: (batch: PreparedPage) => Promise<string[]>;
}) {
  safeMode(input.mode);
  const history = input.historyPage;
  const sessionKey = history?.sessionKey;
  const approved = input.approvedSources.find((item) => item.sessionKey === sessionKey);
  if (!approved || !approved.sessionId) throw new Error('history source is not explicitly allowlisted');
  if (!Array.isArray(history?.messages) || history.messages.length > 64 || history.truncated || history.contentTruncated || history.droppedMessages) throw new Error('native history page incomplete or over bound');
  if (Buffer.byteLength(JSON.stringify(history), 'utf8') > MAX_HISTORY_PAGE_BYTES) throw new Error('native history page exceeds 64 KiB bound');
  if (input.historyRequest?.sessionKey !== sessionKey || input.historyRequest.conversationOnly !== true) throw new Error('native history request/source mismatch');
  const limit = input.limit ?? input.historyRequest.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > 64 || input.historyRequest.limit !== limit || history.messages.length > limit) throw new Error('history request limit mismatch');
  const next = await resolveGatewayHistoryRequest({ sessionKey, mode: input.mode, limit, transcriptSessionId: approved.sessionId, loadCheckpoint: input.loadCheckpoint });
  if (next.complete || !next.request) throw new Error('history source is already complete');
  if (!sameHistoryRequest(input.historyRequest, next.request)) throw new Error('native history request is stale or does not match the checkpoint');
  input.assertCurrent();
  const batch = prepareGatewayHistoryPage(history, input.extractions, next.checkpoint, input.mode, approved.sessionId);
  if (input.dryRun === true) {
    input.assertCurrent();
    const nextRequest = input.mode === 'daily-incremental' || batch.has_more
      ? requestFor(batch.checkpoint_proposal, sessionKey, input.mode, limit, approved.sessionId)
      : null;
    return { session_key: sessionKey, mode: input.mode, messages: history.messages.length, writes: batch.writes.length, source_keys: batch.writes.map((write) => write.source_key), has_more: batch.has_more, checkpoint_saved: false, dry_run: true, next_request: nextRequest };
  }
  const acknowledged = batch.writes.length ? await input.writeBatch(batch) : [];
  const expected = new Set(batch.writes.map((write) => write.source_key));
  const ack = new Set(acknowledged);
  if (expected.size !== ack.size || [...expected].some((key) => !ack.has(key))) throw new Error('checkpoint withheld: missing or unexpected write acknowledgements');
  input.beforeEffect();
  await input.saveCheckpoint(sessionKey, input.mode, batch.checkpoint_proposal);
  input.assertCurrent();
  const nextRequest = input.mode === 'daily-incremental' || batch.has_more
    ? requestFor(batch.checkpoint_proposal, sessionKey, input.mode, limit, approved.sessionId)
    : null;
  return { session_key: sessionKey, mode: input.mode, messages: history.messages.length, writes: expected.size, has_more: batch.has_more, checkpoint_saved: true, dry_run: false, next_request: nextRequest };
}

/** Atomic local checkpoint files, scoped by session + mode; no transcript text is stored. */
export function createFileCheckpointStore(root = join(homedir(), '.openclaw', 'memory-history-checkpoints')) {
  const fileFor = (sessionKey: string, mode: string) => join(root, createHash('sha256').update(`${sessionKey}\0${mode}`).digest('hex') + '.json');
  return {
    async load(sessionKey: string, mode: string): Promise<Checkpoint | undefined> {
      try {
        const value = JSON.parse(await readFile(fileFor(sessionKey, mode), 'utf8'));
        if (value.session_key !== sessionKey || value.mode !== mode) throw new Error('checkpoint scope mismatch');
        return value;
      } catch (error: any) { if (error?.code === 'ENOENT') return undefined; throw error; }
    },
    async save(sessionKey: string, mode: string, checkpoint: Checkpoint) {
      if (checkpoint.session_key !== sessionKey || checkpoint.mode !== mode) throw new Error('checkpoint scope mismatch');
      await mkdir(root, { recursive: true, mode: 0o700 });
      const target = fileFor(sessionKey, mode);
      const lockPath = `${target}.lock`;
      let lock;
      try { lock = await open(lockPath, 'wx', 0o600); } catch { throw new Error('checkpoint is already being updated'); }
      const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
      try {
        const output = await open(temp, 'wx', 0o600);
        try { await output.writeFile(JSON.stringify(checkpoint)); await output.sync(); }
        finally { await output.close(); }
        await rename(temp, target);
        const directory = await open(root, 'r');
        try { await directory.sync(); } finally { await directory.close(); }
      } finally {
        await rm(temp, { force: true });
        await lock.close();
        await rm(lockPath, { force: true });
      }
    },
  };
}
