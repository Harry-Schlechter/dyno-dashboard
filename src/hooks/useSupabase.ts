import { useState, useEffect, useCallback, useContext, useRef } from 'react';
import { supabase, USER_ID } from '../lib/supabase';
import { LiveTickContext, LIVE_TABLES } from '../lib/liveTick';

interface UseSupabaseOptions {
  table: string;
  select?: string;
  filters?: Record<string, any>;
  order?: { column: string; ascending?: boolean };
  limit?: number;
  enabled?: boolean;
  isView?: boolean;
  /** Set true for tables that don't have a user_id column (e.g. workout_exercises joins via workout_id). */
  skipUserFilter?: boolean;
}

interface UseSupabaseResult<T> {
  data: T[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useSupabase<T = any>({
  table,
  select = '*',
  filters = {},
  order,
  limit,
  enabled = true,
  isView = false,
  skipUserFilter = false,
}: UseSupabaseOptions): UseSupabaseResult<T> {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tick = useContext(LiveTickContext);
  const tickRef = useRef(tick);
  const silentRef = useRef(false);

  const fetchData = useCallback(async () => {
    if (!enabled) return;
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }

    try {
      let query = supabase.from(table).select(select);

      // Add user_id filter for tables (not views, which may already filter)
      if (!isView && !skipUserFilter) {
        query = query.eq('user_id', USER_ID);
      }

      // Apply additional filters
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          if (typeof value === 'object' && ('gte' in value || 'lte' in value)) {
            if ('gte' in value) query = query.gte(key, value.gte);
            if ('lte' in value) query = query.lte(key, value.lte);
          } else {
            query = query.eq(key, value);
          }
        }
      });

      if (order) {
        query = query.order(order.column, { ascending: order.ascending ?? false });
      }

      if (limit) {
        query = query.limit(limit);
      }

      const { data: result, error: err } = await query;

      if (err) throw err;
      const next = (result as T[]) || [];
      setData(silent ? prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next) : next);
    } catch (err: any) {
      if (!silent) {
        setError(err.message || 'Failed to fetch data');
        setData([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [table, select, JSON.stringify(filters), order?.column, order?.ascending, limit, enabled, isView, skipUserFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (tick === tickRef.current) return;
    tickRef.current = tick;
    if (!LIVE_TABLES.has(table)) return;
    silentRef.current = true;
    fetchData();
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  return { data, loading, error, refetch: fetchData };
}
