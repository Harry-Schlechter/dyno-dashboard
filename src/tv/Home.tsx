import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C } from './ui';

interface Props { userId: string }

interface Briefing {
  headline: string;
  body: { sections?: { kind: string; label: string; items: string[] }[] } | null;
}
interface Recovery { score: number; band: 'green' | 'yellow' | 'red' }
interface NetWorth { net_worth: number }
interface Vitals { calories_in: number | null; active_calories: number | null; protein_g: number | null; sleep_hours: number | null }
interface Task { id: string; title: string; priority: number | null; due_date: string | null }
interface Insight { observation: string; category: string | null }

const BAND_COLOR: Record<string, string> = { green: '#4CAF50', yellow: '#FFB74D', red: '#E57373' };

function fmtMoney(n: number) {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function lastMonthStart() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 10);
}

const Clock: React.FC = () => {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' });
  const date = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  return (
    <div style={{ textAlign: 'right', flexShrink: 0 }}>
      <div style={{ fontSize: 54, fontWeight: 700, lineHeight: 1, color: C.text }}>{time}</div>
      <div style={{ fontSize: 16, color: C.dim, marginTop: 4 }}>{date}</div>
    </div>
  );
};

const Lbl: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontSize: 12, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 8, flexShrink: 0 }}>{children}</div>
);

const Home: React.FC<Props> = ({ userId }) => {
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorth | null>(null);
  const [netWorthDelta, setNetWorthDelta] = useState<number | null>(null);
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [insights, setInsights] = useState<Insight[]>([]);

  useEffect(() => {
    (async () => {
      const [bRes, rRes, nwRes, snRes, dvRes, tRes, iRes, mRes, slRes] = await Promise.all([
        supabase.from('agent_briefings').select('headline,body').eq('kind', 'morning').order('for_date', { ascending: false }).limit(1).single(),
        supabase.from('recovery_scores').select('score,band').order('date', { ascending: false }).limit(1).single(),
        supabase.from('current_net_worth').select('net_worth').limit(1).single(),
        supabase.from('net_worth_snapshots').select('net_worth').gte('date', lastMonthStart()).order('date', { ascending: true }).limit(1).single(),
        supabase.from('daily_vitals').select('calories_active').eq('date', yesterday()).eq('user_id', userId).single(),
        supabase.from('tasks').select('id,title,priority,due_date').eq('user_id', userId).neq('status', 'completed').neq('status', 'cancelled').order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false }).limit(4),
        supabase.from('agent_observations').select('observation,category').order('created_at', { ascending: false }).limit(2),
        supabase.from('meals').select('calories,protein_g').eq('date', yesterday()).eq('user_id', userId),
        supabase.from('sleep').select('hours').eq('date', yesterday()).eq('user_id', userId).limit(1).single(),
      ]);

      if (bRes.data) setBriefing(bRes.data as Briefing);
      if (rRes.data) setRecovery(rRes.data as Recovery);
      if (nwRes.data) {
        setNetWorth(nwRes.data as NetWorth);
        if (snRes.data) setNetWorthDelta((nwRes.data as NetWorth).net_worth - (snRes.data as { net_worth: number }).net_worth);
      }
      const activeCals = (dvRes.data as any)?.calories_active ?? null;
      const totalCals = mRes.data ? Math.round(mRes.data.reduce((s: number, r: any) => s + (r.calories || 0), 0)) : null;
      const totalProtein = mRes.data ? Math.round(mRes.data.reduce((s: number, r: any) => s + (r.protein_g || 0), 0)) : null;
      const sleepHours = (slRes.data as any)?.hours ?? null;
      setVitals({ calories_in: totalCals, active_calories: activeCals, protein_g: totalProtein, sleep_hours: sleepHours });
      if (tRes.data) setTasks(tRes.data as Task[]);
      if (iRes.data) setInsights(iRes.data as Insight[]);
    })();
  }, [userId]);

  // Extract up to 2 string items from the first section for the header preview
  const briefingItems: string[] = [];
  if (briefing?.body?.sections) {
    for (const sec of briefing.body.sections) {
      for (const item of sec.items) {
        if (typeof item === 'string') briefingItems.push(item);
        if (briefingItems.length >= 2) break;
      }
      if (briefingItems.length >= 2) break;
    }
  }

  const bandColor = recovery ? (BAND_COLOR[recovery.band] ?? C.dim) : C.dim;
  const panel = (extra?: React.CSSProperties): React.CSSProperties => ({
    background: C.panel, borderRadius: 14, padding: '14px 18px', ...extra,
  });

  return (
    <div style={{
      position: 'absolute', inset: 0,
      background: C.bg, color: C.text,
      fontFamily: 'Roboto, system-ui, sans-serif',
      display: 'grid',
      gridTemplateAreas: `"header header header header" "recovery networth yesterday tasks" "insights insights insights tasks"`,
      gridTemplateColumns: '1fr 1fr 1fr 1.3fr',
      gridTemplateRows: 'auto 1fr 1fr',
      gap: 12,
      padding: '18px 24px',
      boxSizing: 'border-box',
    }}>

      {/* Header */}
      <div style={panel({ gridArea: 'header', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 32 })}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: C.accent, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 6 }}>Morning Briefing</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: C.text, lineHeight: 1.3, marginBottom: briefingItems.length ? 8 : 0 }}>
            {briefing?.headline ?? 'Loading…'}
          </div>
          {briefingItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {briefingItems.map((item, i) => (
                <div key={i} style={{ fontSize: 15, color: C.dim, lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  · {item}
                </div>
              ))}
            </div>
          )}
        </div>
        <Clock />
      </div>

      {/* Recovery */}
      <div style={panel({ gridArea: 'recovery', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 })}>
        <Lbl>Recovery</Lbl>
        <div style={{ fontSize: 64, fontWeight: 800, color: bandColor, lineHeight: 1 }}>{recovery?.score ?? '—'}</div>
        <div style={{ fontSize: 16, color: bandColor, fontWeight: 600, textTransform: 'capitalize' }}>{recovery?.band ?? '—'}</div>
      </div>

      {/* Net Worth */}
      <div style={panel({ gridArea: 'networth', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 })}>
        <Lbl>Net Worth</Lbl>
        <div style={{ fontSize: 48, fontWeight: 800, color: C.text, lineHeight: 1 }}>{netWorth ? fmtMoney(netWorth.net_worth) : '—'}</div>
        {netWorthDelta !== null && (
          <div style={{ fontSize: 15, color: netWorthDelta >= 0 ? C.good : C.bad, fontWeight: 600 }}>
            {netWorthDelta >= 0 ? '+' : ''}{fmtMoney(netWorthDelta)} mo
          </div>
        )}
      </div>

      {/* Yesterday */}
      <div style={panel({ gridArea: 'yesterday', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 })}>
        <Lbl>Yesterday</Lbl>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 20px', textAlign: 'center', width: '100%' }}>
          <div>
            <div style={{ fontSize: 36, fontWeight: 700, color: C.text, lineHeight: 1 }}>{vitals?.calories_in ?? '—'}</div>
            <div style={{ fontSize: 12, color: C.dim }}>cal in</div>
          </div>
          <div>
            <div style={{ fontSize: 36, fontWeight: 700, color: C.text, lineHeight: 1 }}>{vitals?.protein_g != null ? `${vitals.protein_g}g` : '—'}</div>
            <div style={{ fontSize: 12, color: C.dim }}>protein</div>
          </div>
          <div>
            <div style={{ fontSize: 36, fontWeight: 700, color: C.text, lineHeight: 1 }}>{vitals?.sleep_hours != null ? `${vitals.sleep_hours}h` : '—'}</div>
            <div style={{ fontSize: 12, color: C.dim }}>sleep</div>
          </div>
          <div>
            <div style={{ fontSize: 36, fontWeight: 700, color: C.text, lineHeight: 1 }}>{vitals?.active_calories ?? '—'}</div>
            <div style={{ fontSize: 12, color: C.dim }}>active cal</div>
          </div>
        </div>
      </div>

      {/* Tasks — spans rows 2+3 */}
      <div style={panel({ gridArea: 'tasks', display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden' })}>
        <Lbl>Tasks</Lbl>
        {tasks.length === 0 ? (
          <div style={{ fontSize: 18, color: C.dim, margin: 'auto' }}>No open tasks</div>
        ) : tasks.map(t => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: `1px solid ${C.panel2}` }}>
            <div style={{ width: 8, height: 8, borderRadius: 4, flexShrink: 0, background: t.priority != null && t.priority <= 1 ? C.bad : t.priority === 2 ? C.warn : C.dim }} />
            <div style={{ fontSize: 18, color: C.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
          </div>
        ))}
      </div>

      {/* Insights */}
      <div style={panel({ gridArea: 'insights', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' })}>
        <Lbl>Insights</Lbl>
        {insights.length === 0 ? (
          <div style={{ fontSize: 18, color: C.dim }}>No insights yet</div>
        ) : insights.map((ins, i) => (
          <div key={i} style={{ paddingBottom: i < insights.length - 1 ? 8 : 0, borderBottom: i < insights.length - 1 ? `1px solid ${C.panel2}` : undefined }}>
            {ins.category && <div style={{ fontSize: 11, color: C.accent, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>{ins.category}</div>}
            <div style={{ fontSize: 18, color: C.text, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } as React.CSSProperties}>{ins.observation}</div>
          </div>
        ))}
      </div>

    </div>
  );
};

export default Home;
