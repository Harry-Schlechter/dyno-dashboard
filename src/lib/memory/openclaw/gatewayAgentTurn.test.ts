// @ts-nocheck CRA supplies Jest globals at test runtime; the app tsconfig does not.
import { bindMemoryRpcWriter, bindOpenClawAgentTurn, createFileCheckpointStore, prepareGatewayHistoryPage, processGatewayHistoryPage, resolveGatewayHistoryRequest, runGatewayAgentTurn, runGatewayHistoryDryRun } from './gatewayAgentTurn';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const history = { sessionKey: 'synthetic:owner:dm', sessionId: 'transcript-1', hasMore: true, olderCursor: 'older-2', messages: [
  { id: 'u1', role: 'user', content: 'I prefer a quiet table.', metadata: { id: 'u1', senderIsOwner: true } },
  { id: 'a1', role: 'assistant', content: 'Understood.', metadata: { id: 'a1', senderIsOwner: false } },
] };
const extractions = [{ supporting_messages: [{ message_id: 'u1', evidence_excerpt: 'I prefer a quiet table.' }], claims: [{ claim: 'The user prefers a quiet table.', evidence_message_ids: ['u1'] }] }];

describe('Gateway agent-turn history adapter', () => {
  test('uses native ports and saves a scoped checkpoint after acknowledged synthetic writes', async () => {
    const historyCalls: any[] = []; const modelCalls: any[] = []; const saves: any[] = [];
    const ports = bindOpenClawAgentTurn({
      sessionsHistory: async (request) => { historyCalls.push(request); return history; },
      runtimeLlm: { complete: async (request) => { modelCalls.push(request); return { text: JSON.stringify(extractions), stopReason: 'stop' }; } },
      preparePage: (page, output, checkpoint, mode) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: async (batch) => batch.writes.map((write) => write.source_key),
      loadCheckpoint: async () => undefined,
      saveCheckpoint: async (key, mode, checkpoint) => { saves.push({ key, mode, checkpoint }); },
    });
    const result = await runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports, limit: 2 });
    expect(result).toMatchObject({ messages: 2, writes: 1, checkpoint_saved: true, has_more: true, next_request: { cursor: 'older-2' } });
    expect(historyCalls[0]).toMatchObject({ sessionKey: history.sessionKey, limit: 2, conversationOnly: true });
    expect(modelCalls[0].purpose).toBe('dyno.memory.history-extraction');
    expect(saves).toHaveLength(1);
    expect(saves[0].checkpoint.completed_message_ids).toEqual(['u1']);
    expect(JSON.stringify(saves[0])).not.toContain('I prefer a quiet table.');
  });

  test('bounded dry-run uses history and host-model ports but never writes or checkpoints', async () => {
    const historyCalls: any[] = []; const modelCalls: any[] = []; const writes: any[] = []; const saves: any[] = [];
    const ports = bindOpenClawAgentTurn({
      sessionsHistory: async (request) => { historyCalls.push(request); return history; },
      runtimeLlm: { complete: async (request) => { modelCalls.push(request); return { text: JSON.stringify(extractions), stopReason: 'stop' }; } },
      preparePage: (page, output, checkpoint, mode) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: async (batch) => { writes.push(batch); return batch.writes.map((write) => write.source_key); },
      loadCheckpoint: async () => undefined,
      saveCheckpoint: async (...args) => { saves.push(args); },
    });
    const result = await runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports, limit: 2, dryRun: true });
    expect(result).toMatchObject({ messages: 2, writes: 1, checkpoint_saved: false, dry_run: true });
    expect(result.source_keys).toHaveLength(1);
    expect(historyCalls[0]).toMatchObject({ sessionKey: history.sessionKey, limit: 2, conversationOnly: true });
    expect(modelCalls[0].purpose).toBe('dyno.memory.history-extraction');
    expect(writes).toHaveLength(0);
    expect(saves).toHaveLength(0);
  });

  test('agent-supplied native history page reaches host completion through fail-closed dry-run bridge', async () => {
    const calls: any[] = [];
    const result = await runGatewayHistoryDryRun({
      historyPage: history, mode: 'historical-backfill', limit: 2,
      runtimeLlm: { complete: async (request) => { calls.push(request); return { text: JSON.stringify(extractions), stopReason: 'stop' }; } },
    });
    expect(result).toMatchObject({ messages: 2, writes: 1, dry_run: true, checkpoint_saved: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].purpose).toBe('dyno.memory.history-extraction');
  });

  test('daily incremental resumes from newer cursor and returns the next cursor', async () => {
    const requests: any[] = [];
    const checkpoint = { session_key: history.sessionKey, mode: 'daily-incremental', newer_cursor: 'newer-1', completed_message_ids: ['u0'] };
    const dailyPage = { ...history, hasMore: true, newerCursor: 'newer-2' };
    const ports = {
      readHistory: async (request: any) => { requests.push(request); return dailyPage; },
      complete: async () => '[]',
      preparePage: (page: any, output: any, prior: any, mode: string) => prepareGatewayHistoryPage(page, output, prior, mode),
      writeBatch: async () => [], loadCheckpoint: async () => checkpoint, saveCheckpoint: async () => {},
    };
    const result = await runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'daily-incremental', ports });
    expect(requests[0]).toMatchObject({ cursor: 'newer-1', conversationOnly: true });
    expect(result).toMatchObject({ checkpoint_saved: true, next_request: { cursor: 'newer-2' } });
  });

  test('daily incremental uses transcript UUID plus last-owner-message anchor when no cursor exists', async () => {
    const requests: any[] = [];
    const checkpoint = { session_key: history.sessionKey, mode: 'daily-incremental', last_owner_message_id: 'u0', transcript_session_id: 'transcript-uuid' };
    const ports = {
      readHistory: async (request: any) => { requests.push(request); return { ...history, hasMore: false }; },
      complete: async () => '[]',
      preparePage: (page: any, output: any, prior: any, mode: string) => prepareGatewayHistoryPage(page, output, prior, mode),
      writeBatch: async () => [], loadCheckpoint: async () => checkpoint, saveCheckpoint: async () => {},
    };
    await runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'daily-incremental', ports });
    expect(requests[0]).toMatchObject({ sessionId: 'transcript-uuid', messageId: 'u0', conversationOnly: true });
  });

  test('native page adapter validates the approved request, writes, then saves UUID-bound checkpoint', async () => {
    const saves: any[] = []; const writeCalls: any[] = []; const guard = jest.fn();
    const result = await processGatewayHistoryPage({
      historyPage: history, historyRequest: { sessionKey: history.sessionKey, limit: 2, conversationOnly: true },
      extractions, mode: 'historical-backfill', limit: 2,
      approvedSources: [{ sessionKey: history.sessionKey, sessionId: 'e107cbe6-f02b-47b6-aa00-408632ecedd6' }],
      assertCurrent: guard, beforeEffect: guard, loadCheckpoint: async () => undefined,
      saveCheckpoint: async (...args: any[]) => { saves.push(args); },
      writeBatch: async (batch: any) => { writeCalls.push(batch); return batch.writes.map((write: any) => write.source_key); },
    });
    expect(result).toMatchObject({ writes: 1, checkpoint_saved: true, dry_run: false, next_request: { cursor: 'older-2' } });
    expect(writeCalls).toHaveLength(1);
    expect(saves).toHaveLength(1);
    expect(saves[0][2].transcript_session_id).toBe('e107cbe6-f02b-47b6-aa00-408632ecedd6');
    expect(guard).toHaveBeenCalled();
  });

  test('native page dry run has no batch write or checkpoint effect', async () => {
    const writes: any[] = []; const saves: any[] = [];
    const result = await processGatewayHistoryPage({
      historyPage: history, historyRequest: { sessionKey: history.sessionKey, limit: 2, conversationOnly: true },
      extractions, mode: 'historical-backfill', limit: 2, dryRun: true,
      approvedSources: [{ sessionKey: history.sessionKey, sessionId: 'e107cbe6-f02b-47b6-aa00-408632ecedd6' }],
      assertCurrent: () => {}, beforeEffect: () => {}, loadCheckpoint: async () => undefined,
      saveCheckpoint: async (...args: any[]) => { saves.push(args); },
      writeBatch: async (batch: any) => { writes.push(batch); return batch.writes.map((write: any) => write.source_key); },
    });
    expect(result).toMatchObject({ writes: 1, checkpoint_saved: false, dry_run: true });
    expect(writes).toHaveLength(0); expect(saves).toHaveLength(0);
  });

  test('native page adapter rejects unapproved source and stale continuation before writing', async () => {
    const base: any = {
      historyPage: history, historyRequest: { sessionKey: history.sessionKey, limit: 2, conversationOnly: true },
      extractions, mode: 'historical-backfill', limit: 2,
      approvedSources: [{ sessionKey: 'another-session', sessionId: 'e107cbe6-f02b-47b6-aa00-408632ecedd6' }],
      assertCurrent: () => {}, beforeEffect: () => {}, loadCheckpoint: async () => undefined,
      saveCheckpoint: async () => {}, writeBatch: async () => [],
    };
    await expect(processGatewayHistoryPage(base)).rejects.toThrow('not explicitly allowlisted');
    base.approvedSources = [{ sessionKey: history.sessionKey, sessionId: 'e107cbe6-f02b-47b6-aa00-408632ecedd6' }];
    base.loadCheckpoint = async () => ({ session_key: history.sessionKey, mode: 'historical-backfill', has_more: true, older_cursor: 'older-newer', completed_message_ids: [] });
    await expect(processGatewayHistoryPage(base)).rejects.toThrow('stale or does not match');
  });

  test('next-request adapter fails closed when a backfill checkpoint lacks its continuation', async () => {
    await expect(resolveGatewayHistoryRequest({
      sessionKey: history.sessionKey, mode: 'historical-backfill', transcriptSessionId: 'e107cbe6-f02b-47b6-aa00-408632ecedd6',
      loadCheckpoint: async () => ({ session_key: history.sessionKey, mode: 'historical-backfill', has_more: true }),
    })).rejects.toThrow('no usable continuation');
  });

  test('rejects assistant evidence and does not persist checkpoint', async () => {
    const bad = [{ ...extractions[0], supporting_messages: [{ message_id: 'a1', evidence_excerpt: 'Understood.' }] }];
    const saves: any[] = [];
    const ports = {
      readHistory: async () => history, complete: async () => JSON.stringify(bad),
      preparePage: (page: any, output: any, checkpoint: any, mode: string) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: async () => [], loadCheckpoint: async () => undefined, saveCheckpoint: async (...args: any[]) => { saves.push(args); },
    };
    await expect(runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports })).rejects.toThrow('unverified owner evidence');
    expect(saves).toHaveLength(0);
  });

  test('rejects oversized native history before model extraction', async () => {
    const oversized = { ...history, messages: [{ ...history.messages[0], content: 'x'.repeat(65 * 1024) }] };
    const complete = jest.fn(async () => '[]');
    const ports = { readHistory: async () => oversized, complete, preparePage: prepareGatewayHistoryPage,
      writeBatch: async () => [], loadCheckpoint: async () => undefined, saveCheckpoint: async () => {} };
    await expect(runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports })).rejects.toThrow('exceeds 64 KiB');
    expect(complete).not.toHaveBeenCalled();
  });

  test('rejects relationship edges with an empty evidence citation list', () => {
    const bad = [{ ...extractions[0], relationships: [{ from_entity_name: 'Harry', to_entity_name: 'quiet table', relation: 'prefers', evidence_message_ids: [] }] }];
    expect(() => prepareGatewayHistoryPage(history, bad, undefined, 'historical-backfill')).toThrow('invalid relationship evidence');
  });

  test('withholds checkpoint on missing write acknowledgement', async () => {
    const saves: any[] = [];
    const ports = { readHistory: async () => history, complete: async () => JSON.stringify(extractions),
      preparePage: (page: any, output: any, checkpoint: any, mode: string) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: async () => [], loadCheckpoint: async () => undefined, saveCheckpoint: async (...args: any[]) => { saves.push(args); } };
    await expect(runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports })).rejects.toThrow('checkpoint withheld');
    expect(saves).toHaveLength(0);
  });

  test('file store persists private checkpoint without transcript text and fences scope', async () => {
    const root = await mkdtemp(join(tmpdir(), 'gateway-checkpoint-'));
    try {
      const store = createFileCheckpointStore(root);
      const checkpoint = { session_key: 'synthetic:owner:dm', mode: 'historical-backfill', completed_message_ids: ['u1'], older_cursor: 'older-2' };
      await store.save(checkpoint.session_key, checkpoint.mode, checkpoint);
      expect(await store.load(checkpoint.session_key, checkpoint.mode)).toEqual(checkpoint);
      await expect(store.save('other-session', checkpoint.mode, checkpoint as any)).rejects.toThrow('scope mismatch');
      const files = await import('fs/promises').then((fs) => fs.readdir(root));
      expect(files).toHaveLength(1);
      expect(await readFile(join(root, files[0]), 'utf8')).not.toContain('transcript text');
      expect(await readFile(join(root, files[0]), 'utf8')).not.toContain('I prefer a quiet table.');
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  test('preflights graph RPC before claim writes', async () => {
    const events: string[] = [];
    const writer: any = { preflightRelationships: async () => { events.push('preflight'); throw new Error('PGRST202'); }, write: async () => { events.push('claim'); }, writeRelationships: async () => { events.push('edge'); } };
    const batch: any = { writes: [{ source_type: 'import', source_key: 'k', claims: [{ claim: 'synthetic' }], relationships: [{ from_entity_name: 'A', to_entity_name: 'B', relation: 'knows' }] }] };
    await expect(bindMemoryRpcWriter(writer)(batch)).rejects.toThrow('PGRST202');
    expect(events).toEqual(['preflight']);
  });

  test('mock model extraction flows through acknowledged RPC batch writer before checkpoint', async () => {
    const events: string[] = []; const saves: any[] = [];
    const writer: any = {
      preflightRelationships: async () => { events.push('preflight'); },
      write: async (payload: any) => { events.push(`claim:${payload.source_key}`); return { ok: true }; },
      writeRelationships: async (_type: string, key: string) => { events.push(`edges:${key}`); return { ok: true }; },
    };
    const modelOutput = [{
      supporting_messages: [{ message_id: 'u1', evidence_excerpt: 'I prefer a quiet table.' }],
      claims: [{ claim: 'The user prefers a quiet table.' }],
      relationships: [{ from_entity_name: 'Harry', to_entity_name: 'quiet table', relation: 'prefers' }],
    }];
    const ports = bindOpenClawAgentTurn({
      sessionsHistory: async () => history,
      runtimeLlm: { complete: async () => { events.push('model'); return { text: JSON.stringify(modelOutput), stopReason: 'stop' }; } },
      preparePage: (page, output, checkpoint, mode) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: bindMemoryRpcWriter(writer, () => events.push('guard')),
      loadCheckpoint: async () => undefined,
      saveCheckpoint: async (_key, _mode, checkpoint) => { events.push('checkpoint'); saves.push(checkpoint); },
    });
    const result = await runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports, limit: 2 });
    expect(result).toMatchObject({ writes: 1, checkpoint_saved: true });
    expect(events.indexOf('model')).toBeLessThan(events.indexOf('preflight'));
    expect(events.indexOf('preflight')).toBeLessThan(events.findIndex((event) => event.startsWith('claim:')));
    expect(events.some((event) => event.startsWith('edges:'))).toBe(true);
    expect(events.at(-1)).toBe('checkpoint');
    expect(saves).toHaveLength(1);
  });

  test('failed relationship RPC rejects batch and withholds checkpoint acknowledgement', async () => {
    const events: string[] = []; const saves: any[] = [];
    const writer: any = {
      preflightRelationships: async () => { events.push('preflight'); },
      write: async () => { events.push('claim'); return { ok: true }; },
      writeRelationships: async () => { events.push('edges'); throw new Error('RPC denied'); },
    };
    const ports = {
      readHistory: async () => history, complete: async () => JSON.stringify([{
        supporting_messages: [{ message_id: 'u1', evidence_excerpt: 'I prefer a quiet table.' }],
        claims: [{ claim: 'The user prefers a quiet table.' }],
        relationships: [{ from_entity_name: 'Harry', to_entity_name: 'quiet table', relation: 'prefers' }],
      }]),
      preparePage: (page: any, output: any, checkpoint: any, mode: string) => prepareGatewayHistoryPage(page, output, checkpoint, mode),
      writeBatch: bindMemoryRpcWriter(writer, () => events.push('guard')), loadCheckpoint: async () => undefined,
      saveCheckpoint: async (...args: any[]) => { saves.push(args); },
    };
    await expect(runGatewayAgentTurn({ sessionKey: history.sessionKey, mode: 'historical-backfill', ports })).rejects.toThrow('RPC denied');
    expect(events).toContain('claim'); expect(events).toContain('edges'); expect(saves).toHaveLength(0);
  });
});
