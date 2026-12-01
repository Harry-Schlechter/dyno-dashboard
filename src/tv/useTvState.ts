import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

export interface TvLocation { name: string; lat: number; lon: number }
export interface TvState {
  scene: string;
  params: Record<string, any>;
  private: boolean;
  config: { location: TvLocation };
}

export const DEFAULT_LOCATION: TvLocation = { name: 'Morris Park, Bronx', lat: 40.8537, lon: -73.8567 };
const DEFAULT_STATE: TvState = { scene: 'ambient', params: {}, private: false, config: { location: DEFAULT_LOCATION } };

function normalize(row: any): TvState {
  return {
    scene: row?.scene || 'ambient',
    params: row?.params || {},
    private: !!row?.private,
    config: { location: row?.config?.location || DEFAULT_LOCATION },
  };
}

/** Live scene state: initial fetch + realtime + 30s poll fallback. Creates the row if missing. */
export function useTvState(userId: string | undefined) {
  const [state, setState] = useState<TvState>(DEFAULT_STATE);
  const [ready, setReady] = useState(false);
  const userRef = useRef(userId);
  userRef.current = userId;

  const load = useCallback(async () => {
    if (!userRef.current) return;
    const { data, error } = await supabase.from('tv_state').select('*').eq('user_id', userRef.current).maybeSingle();
    if (error) return;
    if (!data) {
      await supabase.from('tv_state').insert({ user_id: userRef.current });
      setState(DEFAULT_STATE);
    } else {
      setState(normalize(data));
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!userId) return;
    load();
    const ch = supabase
      .channel('tv_state_' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tv_state', filter: `user_id=eq.${userId}` },
        (p: any) => p.new && setState(normalize(p.new)))
      .subscribe();
    const poll = setInterval(load, 30000);
    return () => { clearInterval(poll); supabase.removeChannel(ch); };
  }, [userId, load]);

  const setScene = useCallback(async (scene: string, params: Record<string, any> = {}) => {
    setState(s => ({ ...s, scene, params }));
    if (userRef.current) {
      await supabase.from('tv_state').upsert({ user_id: userRef.current, scene, params, updated_at: new Date().toISOString() });
    }
  }, []);

  return { state, ready, setScene };
}

/** Log an event back to the agent (remote selections, flow completion, journal requests...). */
export async function logTvEvent(userId: string, type: string, payload: Record<string, any> = {}) {
  await supabase.from('tv_events').insert({ user_id: userId, type, payload });
}

/** "Today" in Eastern time (the Fire Stick's own timezone is not trusted). */
export function etDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); // YYYY-MM-DD
}
