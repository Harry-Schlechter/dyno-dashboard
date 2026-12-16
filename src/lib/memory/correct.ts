export type MemoryCorrectionResult = { claimId: string; sourceId: string };

/** Correct an active claim by creating a source-backed replacement through the
 * authenticated Supabase RPC. The RPC preserves the old claim as superseded. */
export async function correctMemoryClaim(
  db: any, claimId: string, correctedClaim: string, reason = '',
): Promise<MemoryCorrectionResult> {
  const { data: auth, error: authError } = await db.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in before correcting memory.');
  if (typeof claimId !== 'string' || !claimId.trim()) throw new Error('Claim ID is required.');
  const corrected = typeof correctedClaim === 'string' ? correctedClaim.trim() : '';
  if (!corrected) throw new Error('Corrected claim is required.');
  if (corrected.length > 2000) throw new Error('Corrected claim must be 2000 characters or fewer.');
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (note.length > 1000) throw new Error('Correction note must be 1000 characters or fewer.');

  const { data, error } = await db.rpc('memory_correct_claim', {
    p_claim_id: claimId, p_corrected_claim: corrected, p_reason: note || null,
  });
  if (error) throw new Error(error.message || 'Could not save correction.');
  if (!data?.claim_id || !data?.source_id) throw new Error('Correction was not confirmed by the database.');
  return { claimId: data.claim_id, sourceId: data.source_id };
}
