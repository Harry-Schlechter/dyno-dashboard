/** Dyno-facing retrieval helpers. The supplied Supabase client must be the
 * user's authenticated client (never a service-role client). */
export async function searchMemory(db: any, query: string, limit = 20) {
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in before searching memory.');
  const term = query.trim();
  if (!term) throw new Error('Search query is required.');
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 20));
  const { data, error } = await db.from('memory_claims')
    .select('id,claim,entity_id,source_id,occurred_at,created_at,memory_entities(name,entity_type),memory_sources(title,source_type,source_key)')
    .eq('status', 'active').textSearch('claim', term, { config: 'english', type: 'websearch' })
    .order('occurred_at', { ascending: false, nullsFirst: false }).limit(safeLimit);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function recentMemory(db: any, limit = 20) {
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in before reading memory.');
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 20));
  const { data, error } = await db.from('memory_claims')
    .select('id,claim,entity_id,source_id,occurred_at,created_at,memory_entities(name,entity_type),memory_sources(title,source_type,source_key)')
    .eq('status', 'active').order('created_at', { ascending: false }).limit(safeLimit);
  if (error) throw new Error(error.message);
  return data || [];
}
