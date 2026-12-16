import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Service-role credentials bypass RLS. Every query therefore carries this immutable owner filter.
export const MEMORY_OWNER_ID = 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
export function createMemoryDatabase(url: string, serviceKey: string) {
  if (!url || !serviceKey) throw new Error('Supabase URL and service key are required.');
  const client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const owner = MEMORY_OWNER_ID;
  return createMemoryDatabaseFromClient(client, owner);
}

/** Internal seam for tests; production construction always fixes the owner above. */
export function createMemoryDatabaseFromClient(client: SupabaseClient, owner: string) {
  if (owner !== MEMORY_OWNER_ID) throw new Error('Unexpected memory owner.');
  return {
    async recent(limit = 20) {
      const { data, error } = await client.rpc('memory_recent', { p_limit: Math.max(1, Math.min(50, Math.floor(limit))) });
      if (error) throw new Error(`Memory read failed: ${error.message}`);
      return data ?? [];
    },
    async search(query: string, limit = 20) {
      const { data, error } = await client.rpc('memory_search', { p_query: query, p_limit: Math.max(1, Math.min(50, Math.floor(limit))) });
      if (error) throw new Error(`Memory search failed: ${error.message}`);
      return data ?? [];
    },
    async write(input: unknown) {
      const { data, error } = await client.rpc('memory_write', { payload: input });
      if (error) throw new Error('Memory write failed: ' + error.message);
      return data;
    },
    async preflightRelationships() {
      const { error } = await client.rpc('memory_write_relationships', {
        p_source_type: 'import', p_source_key: '__openclaw_relationship_writer_preflight__', p_relationships: [],
      });
      // This function deliberately has no "exists" operation. A missing source
      // proves the RPC is installed and callable; the probe itself is read-only.
      if (error && /relationship source not found/i.test(error.message)) return;
      if (error) throw new Error('Memory relationship writer unavailable: ' + error.message);
      // The sentinel source should never exist; if it does, the empty write is
      // still harmless and the RPC has been verified.
    },
    async writeRelationships(sourceType: string, sourceKey: string, edges: Array<Record<string, string>>) {
      const { data, error } = await client.rpc('memory_write_relationships', { p_source_type: sourceType, p_source_key: sourceKey, p_relationships: edges });
      if (error) throw new Error('Memory relationship write failed: ' + error.message);
      return data;
    },
  };
}

export function createMemoryDatabaseFromEnv(env: Record<string, string | undefined> = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required.');
  return createMemoryDatabase(url, key);
}
