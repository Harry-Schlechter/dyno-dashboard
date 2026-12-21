import { useCallback } from 'react';
import { useSupabase } from './useSupabase';
import { supabase, USER_ID } from '../lib/supabase';

export type ArtifactKind = 'morning' | 'trip' | 'project' | 'report' | 'plan' | 'other';
export type ArtifactStatus = 'live' | 'archived';
export type ArtifactVisibility = 'public' | 'private';

export interface Artifact {
  id: string;
  slug: string;
  title: string;
  kind: ArtifactKind;
  status: ArtifactStatus;
  visibility: ArtifactVisibility;
  storage_path: string;
  summary: string | null;
  created_at: string;
}

export const useArtifacts = (status: ArtifactStatus = 'live') => {
  const result = useSupabase<Artifact>({
    table: 'artifacts',
    filters: { status },
    order: { column: 'created_at', ascending: false },
  });

  const setStatus = useCallback(async (id: string, next: ArtifactStatus) => {
    const { error } = await supabase
      .from('artifacts')
      .update({ status: next })
      .eq('id', id)
      .eq('user_id', USER_ID);
    if (!error) result.refetch();
    return error;
  }, [result.refetch]);

  return { ...result, setStatus };
};

export const useArtifact = (slug: string | undefined) => {
  const result = useSupabase<Artifact>({
    table: 'artifacts',
    filters: { slug },
    enabled: !!slug,
  });
  return { artifact: result.data[0] ?? null, loading: result.loading, error: result.error };
};
