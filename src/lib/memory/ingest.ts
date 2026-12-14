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
  if (value.claims.length > 100) throw new Error('At most 100 claims may be imported at once.');
  value.claims.forEach((c: any, i: number) => {
    if (!c || typeof c.claim !== 'string' || !c.claim.trim()) throw new Error('Claim ' + (i + 1) + ' needs non-empty claim text.');
    if (c.entity_name !== undefined && (typeof c.entity_name !== 'string' || !c.entity_name.trim())) throw new Error('Claim ' + (i + 1) + ' has invalid entity_name.');
  });
  return value as MemoryImport;
}
export async function ingestMemory(db: any, data: MemoryImport): Promise<{ sourceId: string; inserted: number }> {
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in before importing memory.');
  const userId = auth.user.id;
  const sourcePayload = JSON.stringify({
    source_type: data.source_type, source_key: data.source_key.trim(), title: data.title.trim(),
    excerpt: data.excerpt || null, source_uri: data.source_uri || null, occurred_at: data.occurred_at || null,
    claims: data.claims.map(item => ({ claim: item.claim.trim(), entity_name: item.entity_name?.trim() || null,
      entity_type: item.entity_type || 'topic', occurred_at: item.occurred_at || data.occurred_at || null })),
  });
  const { data: source, error: sourceError } = await db.from('memory_sources').upsert({
    user_id: userId, source_type: data.source_type, source_key: data.source_key.trim(), title: data.title.trim(),
    excerpt: data.excerpt || null, source_uri: data.source_uri || null, occurred_at: data.occurred_at || null,
    idempotency_key: data.source_type + ':' + data.source_key.trim(), payload_fingerprint: sourcePayload,
  }, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true }).select('id,payload_fingerprint').single();
  if (sourceError || !source?.id) {
    const existing = await db.from('memory_sources').select('id,payload_fingerprint')
      .eq('user_id', userId).eq('idempotency_key', data.source_type + ':' + data.source_key.trim()).single();
    if (existing.error || !existing.data?.id) throw new Error(sourceError?.message || 'Could not save source provenance.');
    if (existing.data.payload_fingerprint !== sourcePayload) throw new Error('Source key already exists with a different payload; use a new source_key.');
    return { sourceId: existing.data.id, inserted: 0 };
  }
  let inserted = 0;
  for (let i = 0; i < data.claims.length; i++) {
    const item = data.claims[i]; let entityId: string | null = null;
    if (item.entity_name) {
      const entity = await db.from('memory_entities').upsert({ user_id: userId, name: item.entity_name.trim(), entity_type: item.entity_type || 'topic' }, { onConflict: 'user_id,entity_type,name' }).select('id').single();
      if (entity.error || !entity.data?.id) throw new Error(entity.error?.message || 'Could not save entity for claim ' + (i + 1) + '.');
      entityId = entity.data.id;
    }
    const result = await db.from('memory_claims').upsert({ user_id: userId, source_id: source.id, entity_id: entityId,
      claim: item.claim.trim(), occurred_at: item.occurred_at || data.occurred_at || null, idempotency_key: data.source_key.trim() + ':' + i,
    }, { onConflict: 'user_id,source_id,idempotency_key', ignoreDuplicates: true }).select('id');
    if (result.error) throw new Error(result.error.message);
    inserted += result.data?.length || 0;
  }
  return { sourceId: source.id, inserted };
}
