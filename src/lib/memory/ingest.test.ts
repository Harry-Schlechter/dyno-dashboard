import { ingestMemory, parseMemoryImport } from './ingest';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
const fixture = JSON.stringify({ source_type: 'note', source_key: 'synthetic:1', title: 'Synthetic note', excerpt: 'Only test data', claims: [{ claim: 'Synthetic claim', entity_name: 'Test entity' }] });
test('parses source-backed synthetic import', () => { expect(parseMemoryImport(fixture).claims[0].claim).toBe('Synthetic claim'); });
test('rejects missing source key and empty claim list', () => {
 expect(() => parseMemoryImport(JSON.stringify({ source_type: 'note', title: 'x', claims: ['x'] }))).toThrow('source_key is required.');
 expect(() => parseMemoryImport(JSON.stringify({ source_type: 'note', source_key: 'x', title: 'x', claims: [] }))).toThrow('at least one claim');
});
test('requires auth and writes stable idempotency keys', async () => {
 const calls: any[] = [];
 const db: any = { auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } } }) }, from: (name: string) => ({ upsert: (row: any, options: any) => {
   calls.push({ table: name, row, options });
   const chain: any = { select: () => chain, single: async () => ({ data: { id: name + '-id' }, error: null }) };
   if (name === 'memory_claims') chain.then = undefined;
   return name === 'memory_claims' ? { select: async () => ({ data: [{ id: 'claim' }], error: null }) } : chain;
 } }) };
 expect(await ingestMemory(db, parseMemoryImport(fixture))).toEqual({ sourceId: 'memory_sources-id', inserted: 1 });
 expect(calls.find(c => c.table === 'memory_claims').row.idempotency_key).toBe('synthetic:1:0');
 await expect(ingestMemory({ auth: { getUser: async () => ({ data: {}, error: null }) } }, parseMemoryImport(fixture))).rejects.toThrow('Sign in');
});
test('same source key accepts identical retries and rejects changed payloads', async () => {
 let saved: any = null;
 const db: any = { auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } } }) }, from: (name: string) => {
   if (name === 'memory_sources') return {
     upsert: (row: any, options: any) => {
       expect(options.ignoreDuplicates).toBe(true);
       const chain: any = { select: () => chain, single: async () => {
         if (saved) return { data: null, error: { message: 'no rows' } };
         saved = { id: 'stable-source', payload_fingerprint: row.payload_fingerprint };
         return { data: saved, error: null };
       } }; return chain;
     },
     select: () => { const query: any = { eq: () => query, single: async () => ({ data: saved, error: null }) }; return query; },
   };
   return { upsert: () => ({ select: async () => ({ data: [], error: null }) }) };
 } };
 const original = parseMemoryImport(JSON.stringify({ ...JSON.parse(fixture), claims: [{ claim: 'Synthetic claim' }] }));
 expect(await ingestMemory(db, original)).toEqual({ sourceId: 'stable-source', inserted: 0 });
 expect(await ingestMemory(db, original)).toEqual({ sourceId: 'stable-source', inserted: 0 });
 await expect(ingestMemory(db, { ...original, title: 'Changed provenance' })).rejects.toThrow('different payload');
});
