export type MemoryImport = {
  source_type: 'conversation' | 'journal' | 'note' | 'import' | 'manual';
  source_key: string; title: string; excerpt?: string; source_uri?: string; occurred_at?: string;
  claims: Array<{ claim: string; entity_name?: string; entity_type?: string; occurred_at?: string }>;
};
const SOURCE_TYPES = new Set(['conversation', 'journal', 'note', 'import', 'manual']);
export function parseMemoryImport(input: string): MemoryImport {
  const value = JSON.parse(input);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected one JSON object.');
  if (!SOURCE_TYPES.has(value.source_type)) throw new Error('Invalid source_type.');
  for (const field of ['source_key', 'title']) if (typeof value[field] !== 'string' || !value[field].trim()) throw new Error(field + ' is required.');
  if (!Array.isArray(value.claims) || !value.claims.length) throw new Error('Add at least one claim.');
  if (value.claims.length > 20) throw new Error('At most 20 claims may be imported at once.');
  value.claims.forEach((c: any, i: number) => {
    if (!c || typeof c.claim !== 'string' || !c.claim.trim()) throw new Error('Claim ' + (i + 1) + ' needs non-empty claim text.');
    if (c.entity_name !== undefined && (typeof c.entity_name !== 'string' || !c.entity_name.trim())) throw new Error('Claim ' + (i + 1) + ' has invalid entity_name.');
  });
  return value as MemoryImport;
}
export async function ingestMemory(db: any, data: MemoryImport): Promise<{ sourceId: string; inserted: number }> {
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in before importing memory.');
  if (typeof db.rpc !== 'function') throw new Error('Atomic memory_write RPC is required for imports.');
  const payload = {
    source_type: data.source_type,
    source_key: data.source_key.trim(),
    title: data.title.trim(),
    ...(data.excerpt ? { excerpt: data.excerpt } : {}),
    ...(data.occurred_at ? { occurred_at: data.occurred_at } : {}),
    claims: data.claims.map(item => ({
      claim: item.claim.trim(),
      ...(item.entity_name ? { entity_name: item.entity_name.trim() } : {}),
      ...(item.entity_type ? { entity_type: item.entity_type } : {}),
      ...(item.occurred_at || data.occurred_at ? { occurred_at: item.occurred_at || data.occurred_at } : {}),
    })),
  };
  const { data: result, error } = await db.rpc('memory_write', { payload });
  if (error) throw new Error('Atomic memory import failed: ' + error.message);
  if (!result || typeof result.source_id !== 'string' || !Array.isArray(result.claim_ids)) {
    throw new Error('Atomic memory import returned an invalid result.');
  }
  return { sourceId: result.source_id, inserted: result.claim_ids.length };
}
