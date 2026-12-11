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

const POLL_MS = 30000;
const MORNING_POLL_MS = 4000; // `tv.py scene morning --step N` writes the row directly; poll closely while the flow is on screen

/** Live scene state: initial fetch + realtime + poll fallback (faster during the morning flow). Creates the row if missing. */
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
      const next = normalize(data);
      setState(s => (JSON.stringify(s) === JSON.stringify(next) ? s : next));
    }
    setReady(true);
  }, []);

  const pollMs = state.scene === 'morning' ? MORNING_POLL_MS : POLL_MS;

  useEffect(() => {
    if (!userId) return;
    load();
    const ch = supabase
      .channel('tv_state_' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tv_state', filter: `user_id=eq.${userId}` },
        (p: any) => {
          if (!p.new) return;
          const next = normalize(p.new);
          setState(s => (JSON.stringify(s) === JSON.stringify(next) ? s : next));
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);

  useEffect(() => {
    if (!userId) return;
    const poll = setInterval(load, pollMs);
    return () => clearInterval(poll);
  }, [userId, load, pollMs]);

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
