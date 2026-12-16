import { recentMemory, searchMemory } from './query';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
function fakeDb(result: any) {
  const calls: any[] = []; const chain: any = { select: () => chain, eq: (...x: any[]) => { calls.push(['eq', ...x]); return chain; }, textSearch: (...x: any[]) => { calls.push(['textSearch', ...x]); return chain; }, order: (...x: any[]) => { calls.push(['order', ...x]); return chain; }, limit: (n: number) => { calls.push(['limit', n]); return Promise.resolve(result); } };
  return { calls, db: { auth: { getUser: async () => ({ data: { user: { id: 'synthetic' } }, error: null }) }, from: (t: string) => { calls.push(['from', t]); return chain; } } };
}
test('search uses authenticated active claims and clamps result count', async () => {
 const f = fakeDb({ data: [{ claim: 'synthetic' }], error: null });
 expect(await searchMemory(f.db, 'synthetic query', 1000)).toEqual([{ claim: 'synthetic' }]);
 expect(f.calls).toContainEqual(['eq', 'status', 'active']); expect(f.calls).toContainEqual(['limit', 100]);
});
test('recent memory reads active claims and returns errors', async () => {
 const f = fakeDb({ data: [], error: null }); expect(await recentMemory(f.db, 10)).toEqual([]);
 const broken = fakeDb({ data: null, error: { message: 'synthetic failure' } });
 await expect(recentMemory(broken.db)).rejects.toThrow('synthetic failure');
});
test('search requires a nonempty query and auth', async () => {
 const f = fakeDb({ data: [], error: null }); await expect(searchMemory(f.db, '  ')).rejects.toThrow('query is required');
 await expect(recentMemory({ auth: { getUser: async () => ({ data: {}, error: null }) } })).rejects.toThrow('Sign in');
});
