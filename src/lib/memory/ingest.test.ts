import { ingestMemory, parseMemoryImport } from './ingest';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
const fixture = JSON.stringify({ source_type: 'note', source_key: 'synthetic:1', title: 'Synthetic note', excerpt: 'Only synthetic test data', claims: [{ claim: 'Synthetic claim', entity_name: 'Test entity' }] });
test('parses source-backed synthetic import', () => { expect(parseMemoryImport(fixture).claims[0].claim).toBe('Synthetic claim'); });
test('rejects missing source key and empty claim list', () => {
 expect(() => parseMemoryImport(JSON.stringify({ source_type: 'note', title: 'x', claims: ['x'] }))).toThrow('source_key is required.');
 expect(() => parseMemoryImport(JSON.stringify({ source_type: 'note', source_key: 'x', title: 'x', claims: [] }))).toThrow('at least one claim');
});
test('submits reviewed payload once through atomic idempotent RPC', async () => {
 const calls: any[] = [];
 const db: any = { auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } } }) }, rpc: async (name: string, args: any) => {
   calls.push({ name, args }); return { data: { source_id: 'stable-source', claim_ids: ['stable-claim'] }, error: null };
 } };
 expect(await ingestMemory(db, parseMemoryImport(fixture))).toEqual({ sourceId: 'stable-source', inserted: 1 });
 expect(calls).toHaveLength(1); expect(calls[0].name).toBe('memory_write');
 expect(calls[0].args.payload.source_key).toBe('synthetic:1');
 expect(calls[0].args.payload.claims[0].claim).toBe('Synthetic claim');
});
test('retries preserve stable source identity and RPC errors propagate without partial client writes', async () => {
 let count = 0;
 const db: any = { auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } } }) }, rpc: async (_: string, args: any) => {
   count++; expect(args.payload.source_key).toBe('synthetic:1');
   if (count === 1) return { data: { source_id: 'stable-source', claim_ids: ['stable-claim'] }, error: null };
   return { data: null, error: { message: 'synthetic rollback' } };
 } };
 expect(await ingestMemory(db, parseMemoryImport(fixture))).toEqual({ sourceId: 'stable-source', inserted: 1 });
 await expect(ingestMemory(db, parseMemoryImport(fixture))).rejects.toThrow('synthetic rollback');
 expect(count).toBe(2);
});
test('requires authentication and atomic RPC', async () => {
 await expect(ingestMemory({ auth: { getUser: async () => ({ data: {}, error: null }) }, rpc: () => {} }, parseMemoryImport(fixture))).rejects.toThrow('Sign in');
 await expect(ingestMemory({ auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } } }) } }, parseMemoryImport(fixture))).rejects.toThrow('Atomic memory_write RPC');
});
