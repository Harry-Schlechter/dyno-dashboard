import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C } from './ui';

interface Props { userId: string }

interface Briefing { title: string; sections: { kind: string; items: string[] }[] }
interface Recovery { score: number; band: 'green' | 'yellow' | 'red' }
interface NetWorth { total_net_worth: number; updated_at: string }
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
  const date = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' });
  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1, color: C.text }}>{time}</div>
      <div style={{ fontSize: 24, color: C.dim, marginTop: 4 }}>{date}</div>
    </div>
  );
};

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
      const [bRes, rRes, nwRes, snRes, vRes, tRes, iRes] = await Promise.all([
        supabase.from('briefings').select('title,sections').eq('kind', 'morning').order('created_at', { ascending: false }).limit(1).single(),
        supabase.from('recovery_scores').select('score,band').order('date', { ascending: false }).limit(1).single(),
        supabase.from('current_net_worth').select('total_net_worth,updated_at').limit(1).single(),
        supabase.from('net_worth_snapshots').select('total_net_worth').gte('snapshot_date', lastMonthStart()).order('snapshot_date', { ascending: true }).limit(1).single(),
        supabase.from('daily_vitals').select('calories_in,active_calories,protein_g,sleep_hours').eq('date', yesterday()).eq('user_id', userId).single(),
        supabase.from('tasks').select('id,title,priority,due_date').eq('user_id', userId).neq('status', 'completed').neq('status', 'cancelled').order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false }).limit(5),
        supabase.from('agent_observations').select('observation,category').order('created_at', { ascending: false }).limit(3),
      ]);

      if (bRes.data) setBriefing(bRes.data as Briefing);
      if (rRes.data) setRecovery(rRes.data as Recovery);
      if (nwRes.data) {
        setNetWorth(nwRes.data as NetWorth);
        if (snRes.data) setNetWorthDelta((nwRes.data as NetWorth).total_net_worth - (snRes.data as { total_net_worth: number }).total_net_worth);
      }
      if (vRes.data) setVitals(vRes.data as Vitals);
      if (tRes.data) setTasks(tRes.data as Task[]);
      if (iRes.data) setInsights(iRes.data as Insight[]);
    })();
  }, [userId]);

  const briefingHighlight = briefing?.sections?.find(s => s.items?.length)?.items?.[0] ?? null;

  const bandColor = recovery ? (BAND_COLOR[recovery.band] ?? C.dim) : C.dim;

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bg, color: C.text, fontFamily: 'Roboto, system-ui, sans-serif', display: 'flex', flexDirection: 'column', padding: '36px 48px', gap: 28, overflow: 'hidden' }}>

      {/* TOP: Briefing + Clock */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 40, flexShrink: 0, background: C.panel, borderRadius: 20, padding: '28px 36px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 20, color: C.accent, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 2, marginBottom: 8 }}>Morning Briefing</div>
          <div style={{ fontSize: 36, fontWeight: 700, color: C.text, lineHeight: 1.2, marginBottom: briefingHighlight ? 12 : 0 }}>
            {briefing?.title ?? 'Loading…'}
          </div>
          {briefingHighlight && (
            <div style={{ fontSize: 24, color: C.dim, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
              • {briefingHighlight}
            </div>
          )}
        </div>
        <Clock />
      </div>

      {/* MIDDLE: Three stat panels */}
      <div style={{ display: 'flex', gap: 24, flexShrink: 0 }}>
        {/* Recovery */}
        <div style={{ flex: 1, background: C.panel, borderRadius: 20, padding: '24px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <div style={{ fontSize: 20, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5 }}>Recovery</div>
          <div style={{ fontSize: 80, fontWeight: 800, color: bandColor, lineHeight: 1 }}>{recovery?.score ?? '—'}</div>
          <div style={{ fontSize: 24, color: bandColor, fontWeight: 600, textTransform: 'capitalize' }}>{recovery?.band ?? '—'}</div>
        </div>

        {/* Net Worth */}
        <div style={{ flex: 1, background: C.panel, borderRadius: 20, padding: '24px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <div style={{ fontSize: 20, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5 }}>Net Worth</div>
          <div style={{ fontSize: 64, fontWeight: 800, color: C.text, lineHeight: 1 }}>{netWorth ? fmtMoney(netWorth.total_net_worth) : '—'}</div>
          {netWorthDelta !== null && (
            <div style={{ fontSize: 24, color: netWorthDelta >= 0 ? C.good : C.bad, fontWeight: 600 }}>
              {netWorthDelta >= 0 ? '+' : ''}{fmtMoney(netWorthDelta)} vs last month
            </div>
          )}
        </div>

        {/* Yesterday */}
        <div style={{ flex: 1, background: C.panel, borderRadius: 20, padding: '24px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <div style={{ fontSize: 20, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5 }}>Yesterday</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 32px', textAlign: 'center' }}>
            <div>
              <div style={{ fontSize: 36, fontWeight: 700, color: C.text }}>{vitals?.calories_in ?? '—'}</div>
              <div style={{ fontSize: 20, color: C.dim }}>cal in</div>
            </div>
            <div>
              <div style={{ fontSize: 36, fontWeight: 700, color: C.text }}>{vitals?.active_calories ?? '—'}</div>
              <div style={{ fontSize: 20, color: C.dim }}>active cal</div>
            </div>
            <div>
              <div style={{ fontSize: 36, fontWeight: 700, color: C.text }}>{vitals?.protein_g != null ? `${vitals.protein_g}g` : '—'}</div>
              <div style={{ fontSize: 20, color: C.dim }}>protein</div>
            </div>
            <div>
              <div style={{ fontSize: 36, fontWeight: 700, color: C.text }}>{vitals?.sleep_hours != null ? `${vitals.sleep_hours}h` : '—'}</div>
              <div style={{ fontSize: 20, color: C.dim }}>sleep</div>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM: Tasks + Insights */}
      <div style={{ flex: 1, display: 'flex', gap: 24, minHeight: 0 }}>
        {/* Tasks */}
        <div style={{ flex: 1, background: C.panel, borderRadius: 20, padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>
          <div style={{ fontSize: 20, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, flexShrink: 0 }}>Tasks</div>
          {tasks.length === 0 ? (
            <div style={{ fontSize: 28, color: C.dim, margin: 'auto' }}>No open tasks</div>
          ) : tasks.map(t => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: `1px solid ${C.panel2}` }}>
              <div style={{ width: 10, height: 10, borderRadius: 5, background: t.priority != null && t.priority <= 1 ? C.bad : t.priority === 2 ? C.warn : C.dim, flexShrink: 0 }} />
              <div style={{ fontSize: 26, color: C.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
              {t.due_date && <div style={{ fontSize: 20, color: C.dim, flexShrink: 0 }}>{t.due_date}</div>}
            </div>
          ))}
        </div>

        {/* Insights */}
        <div style={{ flex: 1, background: C.panel, borderRadius: 20, padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
          <div style={{ fontSize: 20, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, flexShrink: 0 }}>Insights</div>
          {insights.length === 0 ? (
            <div style={{ fontSize: 28, color: C.dim, margin: 'auto' }}>No insights yet</div>
          ) : insights.map((ins, i) => (
            <div key={i} style={{ padding: '14px 0', borderBottom: i < insights.length - 1 ? `1px solid ${C.panel2}` : undefined }}>
              {ins.category && <div style={{ fontSize: 18, color: C.accent, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>{ins.category}</div>}
              <div style={{ fontSize: 24, color: C.text, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{ins.observation}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Home;
