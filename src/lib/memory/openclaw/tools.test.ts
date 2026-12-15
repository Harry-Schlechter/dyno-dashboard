import { createMemoryTools, createMemoryWriteTool } from './tools';

declare const describe: (name: string, fn: () => void) => void;
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
declare const jest: any;

describe('OpenClaw memory tool facade', () => {
  test('caps limits and forwards only read operations', async () => {
    const reader = { recent: jest.fn(async (limit: number) => limit), search: jest.fn(async (query: string, limit: number) => [query, limit]) };
    const tools = createMemoryTools(reader);
    await expect(tools.memory_recent({ limit: 900 })).resolves.toBe(50);
    await expect(tools.memory_search({ query: '  hello ', limit: 0 })).resolves.toEqual(['hello', 1]);
    expect(reader.recent).toHaveBeenCalledWith(50);
    expect(reader.search).toHaveBeenCalledWith('hello', 1);
  });
  test('rejects unbounded input', async () => {
    const tools = createMemoryTools({ recent: async () => [], search: async () => [] });
    await expect(tools.memory_search({ query: ' ' })).rejects.toThrow(/query/);
    await expect(tools.memory_recent({ limit: Infinity })).rejects.toThrow(/finite/);
  });
  test('validates and forwards a structured write without changing its graph data', async () => {
    const write = jest.fn(async (input: unknown) => ({ inserted: (input as any).claims.length }));
    const tool = createMemoryWriteTool({ write });
    await expect(tool.memory_write({ source_type: 'manual', source_key: 'brief-1', title: 'Plan', occurred_at: '2026-12-14', claims: [{ claim: 'Chosen approach', entity_name: 'Second brain', entity_type: 'project' }] })).resolves.toEqual({ inserted: 1 });
    expect(write).toHaveBeenCalledWith({ source_type: 'manual', source_key: 'brief-1', title: 'Plan', occurred_at: '2026-12-14', claims: [{ claim: 'Chosen approach', entity_name: 'Second brain', entity_type: 'project' }] });
  });
  test('rejects malformed, oversized, and excessive writes before the writer runs', async () => {
    const write = jest.fn(async () => ({}));
    const tool = createMemoryWriteTool({ write });
    await expect(tool.memory_write({ source_type: 'manual', source_key: 'x', title: 'x', claims: [] })).rejects.toThrow(/claims/);
    await expect(tool.memory_write({ source_type: 'manual', source_key: 'x', title: 'x', claims: [{ claim: 'x', entity_name: ' ' }] })).rejects.toThrow(/entity_name/);
    await expect(tool.memory_write({ source_type: 'manual', source_key: 'x', title: 'x', occurred_at: '2026-12-14T10:00:00', claims: [{ claim: 'x' }] })).rejects.toThrow(/timezone/);
    await expect(tool.memory_write({ source_type: 'manual', source_key: 'x', title: 'x', claims: Array.from({ length: 21 }, () => ({ claim: 'x' })) })).rejects.toThrow(/20/);
    expect(write).not.toHaveBeenCalled();
  });
  test('writes source-linked graph edges only after the claim source is saved', async () => {
    const calls: string[] = [];
    const tool = createMemoryWriteTool({ preflightRelationships: async () => { calls.push('preflight'); }, write: async () => { calls.push('claims'); return { ok: true }; }, writeRelationships: async (type, key, edges) => { calls.push('edges'); expect([type, key, edges]).toEqual(['import', 'history:msg-1', [{ from_entity_name: 'Harry', from_entity_type: 'person', to_entity_name: 'Second brain', to_entity_type: 'project', relation: 'owns' }]]); return {}; } });
    await expect(tool.memory_write({ source_type: 'import', source_key: 'history:msg-1', title: 'Message', claims: [{ claim: 'Harry is building a second brain.' }], relationships: [{ from_entity_name: 'Harry', from_entity_type: 'person', to_entity_name: 'Second brain', to_entity_type: 'project', relation: 'owns' }] })).resolves.toEqual({ ok: true });
    expect(calls).toEqual(['preflight', 'claims', 'edges']);
  });
  test('rejects malformed edges before any write', async () => {
    const write = jest.fn(async () => ({}));
    const preflight = jest.fn(async () => {});
    const tool = createMemoryWriteTool({ write, preflightRelationships: preflight, writeRelationships: async () => ({}) });
    await expect(tool.memory_write({ source_type: 'import', source_key: 'x', title: 'x', claims: [{ claim: 'x' }], relationships: [{ from_entity_name: ' ', to_entity_name: 'y', relation: 'owns' }] })).rejects.toThrow(/from_entity_name/);
    expect(write).not.toHaveBeenCalled();
    expect(preflight).not.toHaveBeenCalled();
  });
  test('refuses relationship writes without a preflight before saving claims', async () => {
    const write = jest.fn(async () => ({}));
    const tool = createMemoryWriteTool({ write, writeRelationships: async () => ({}) });
    await expect(tool.memory_write({ source_type: 'import', source_key: 'x', title: 'x', claims: [{ claim: 'x' }], relationships: [{ from_entity_name: 'a', to_entity_name: 'b', relation: 'owns' }] })).rejects.toThrow(/cannot be verified/);
    expect(write).not.toHaveBeenCalled();
  });
});
