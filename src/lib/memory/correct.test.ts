import { correctMemoryClaim } from './correct';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;

test('calls the atomic correction RPC through the authenticated client', async () => {
  const calls: any[] = [];
  const db: any = {
    auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } }, error: null }) },
    rpc: async (name: string, args: any) => { calls.push({ name, args }); return { data: { claim_id: 'new-id', source_id: 'source-id' }, error: null }; },
  };
  expect(await correctMemoryClaim(db, 'old-id', ' Corrected claim ', ' Verified note ')).toEqual({ claimId: 'new-id', sourceId: 'source-id' });
  expect(calls).toEqual([{ name: 'memory_correct_claim', args: { p_claim_id: 'old-id', p_corrected_claim: 'Corrected claim', p_reason: 'Verified note' } }]);
});

test('rejects missing auth, invalid input, and RPC errors without claiming success', async () => {
  const noAuth: any = { auth: { getUser: async () => ({ data: {}, error: null }) } };
  await expect(correctMemoryClaim(noAuth, 'old-id', 'new claim')).rejects.toThrow('Sign in');
  const db: any = { auth: { getUser: async () => ({ data: { user: { id: 'synthetic-user' } }, error: null }) }, rpc: async () => ({ data: null, error: { message: 'active claim not found' } }) };
  await expect(correctMemoryClaim(db, 'old-id', '  ')).rejects.toThrow('Corrected claim is required');
  await expect(correctMemoryClaim(db, 'old-id', 'new claim')).rejects.toThrow('active claim not found');
});
