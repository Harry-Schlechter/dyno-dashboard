import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C } from './ui';
import { useRemote } from './remote';
import { etDate } from './useTvState';

// Phase-1 ambient: big clock + date + next event. The photo montage (Phase 3) will layer in here.
const Ambient: React.FC<{ userId: string; onStart: () => void; showHint?: boolean }> = ({ userId, onStart, showHint = true }) => {
  const [now, setNow] = useState(new Date());
  const [next, setNext] = useState<{ title: string; when: string } | null>(null);
  useRemote(a => { if (a === 'select') onStart(); });

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.from('calendar_events').select('title,start_time,all_day')
        .eq('user_id', userId).eq('all_day', false).gte('start_time', new Date().toISOString())
        .order('start_time').limit(1);
      const e = data && data[0];
      setNext(e ? { title: e.title, when: new Date(e.start_time).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) } : null);
    };
    load(); const t = setInterval(load, 10 * 60 * 1000); return () => clearInterval(t);
  }, [userId]);

  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true }).format(now);
  const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }).format(now);
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(now)) % 24;
  const night = hour >= 22 || hour < 6;
  // Slow drift of the content to avoid burn-in.
  const m = now.getMinutes();
  const dx = ((m * 7) % 40) - 20, dy = ((m * 11) % 30) - 15;

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Roboto, system-ui, sans-serif', opacity: night ? 0.35 : 1, transition: 'opacity 2s' }}>
      <div style={{ textAlign: 'center', transform: `translate(${dx}px, ${dy}px)`, transition: 'transform 20s linear' }}>
        <div style={{ fontSize: 220, fontWeight: 200, lineHeight: 1 }}>{parts.replace(' AM', '').replace(' PM', '')}<span style={{ fontSize: 60, color: C.dim }}> {parts.slice(-2)}</span></div>
        <div style={{ fontSize: 48, color: C.dim, marginTop: 12 }}>{date}</div>
        {next && <div style={{ fontSize: 34, color: C.dim, marginTop: 40 }}>Next: <span style={{ color: C.text }}>{next.title}</span> · {next.when}</div>}
        {showHint && <div style={{ fontSize: 26, color: '#4a5870', marginTop: 56 }}>Press Select for your morning</div>}
      </div>
    </div>
  );
};

export default Ambient;
