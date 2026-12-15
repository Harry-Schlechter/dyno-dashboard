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
});
