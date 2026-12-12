import React, { useEffect, useState, useRef } from 'react';
import BriefingCard from '../components/home/BriefingCard';
import RecoveryRing from '../components/home/RecoveryRing';
import NetWorthWidget from '../components/home/NetWorthWidget';
import YesterdayAndAveragesWidget from '../components/home/YesterdayAndAveragesWidget';
import StreakBadges from '../components/home/StreakBadges';
import AddTaskWidget from '../components/home/AddTaskWidget';
import { etToday, wallET } from '../lib/et';
import { supabase } from '../lib/supabase';
import { LiveTickContext } from '../lib/liveTick';
import { C } from './ui';

// liveMs: when set (morning flow), widgets silently re-read their live tables on that interval and on realtime changes.
const TvDashboard: React.FC<{ userId: string; liveMs?: number }> = ({ userId, liveMs }) => {
  const [now, setNow] = useState(new Date());
  const [refreshKey, setRefreshKey] = useState(0);
  const [tick, setTick] = useState(0);
  const lastBriefingRef = useRef<string | null>(null);

  useEffect(() => {
    if (!liveMs) return;
    const t = setInterval(() => setTick(k => k + 1), liveMs);
    const ch = supabase.channel('tvdash_live');
    ['agent_briefings', 'recovery_scores', 'sleep', 'agent_observations'].forEach(table =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` }, () => setTick(k => k + 1)));
    ch.subscribe();
    return () => { clearInterval(t); supabase.removeChannel(ch); };
  }, [liveMs, userId]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Poll for new briefings — force remount when a new one lands
  useEffect(() => {
    const today = etToday();
    const poll = async () => {
      const { data } = await supabase.from('agent_briefings')
        .select('generated_at')
        .eq('for_date', today)
        .order('generated_at', { ascending: false })
        .limit(1);
      const latest = data?.[0]?.generated_at;
      if (latest && lastBriefingRef.current && latest !== lastBriefingRef.current) {
        setRefreshKey(k => k + 1);
      }
      if (latest) lastBriefingRef.current = latest;
    };
    poll();
    const t = setInterval(poll, 30_000);
    return () => clearInterval(t);
  }, []);

  const hour = wallET(now).getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const time = now.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York',
  });
  const date = now.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York',
  });

  return (
    <LiveTickContext.Provider value={tick}>
    <div key={refreshKey} style={{
      width: 1920, height: 1080,
      background: C.bg, color: C.text,
      display: 'flex', flexDirection: 'column',
      padding: '24px 40px',
      boxSizing: 'border-box',
      fontFamily: 'Roboto, system-ui, sans-serif',
      overflow: 'hidden',
    }}>

      {/* Top bar ~10% = 108px */}
      <div style={{
        height: 108, flexShrink: 0,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        borderBottom: `1px solid ${C.panel2}`,
        paddingBottom: 16,
        marginBottom: 16,
      }}>
        <div>
          <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1, color: C.text }}>
            {greeting}, Harry 🦕
          </div>
          <div style={{ fontSize: 24, color: C.dim, marginTop: 6 }}>{date}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1, color: C.text, letterSpacing: -1 }}>
            {time}
          </div>
          <StreakBadges />
        </div>
      </div>

      {/* Main area ~75% */}
      <div style={{
        flex: 1, minHeight: 0,
        display: 'flex', gap: 24,
        overflow: 'hidden',
      }}>
        {/* Left column: BriefingCard + AddTaskWidget ~62% */}
        <div style={{ flex: '0 0 62%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
          <div style={{ flex: '1 1 0', minHeight: 0, overflow: 'hidden' }}>
            <BriefingCard />
          </div>
          <div style={{ flex: '0 0 auto' }}>
            <AddTaskWidget tv />
          </div>
        </div>
        {/* Right column: stacked 3 widgets ~45% */}
        <div style={{
          flex: 1, minWidth: 0,
          display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden',
        }}>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><RecoveryRing /></div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><NetWorthWidget /></div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><YesterdayAndAveragesWidget /></div>
        </div>
      </div>
    </div>
    </LiveTickContext.Provider>
  );
};

export default TvDashboard;
