import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C, Row, Empty } from './ui';
import TaskRow, { TaskGrid } from '../components/tasks/TaskRow';
import { TvLocation, DEFAULT_LOCATION, etDate } from './useTvState';

// ── Shared helpers ──────────────────────────────────────────────────────────

const BFWX_ICON = (code: number): string => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code >= 45 && code <= 48) return '🌫️';
  if (code >= 51 && code <= 67) return '🌦️';
  if (code >= 71 && code <= 77) return '❄️';
  if (code >= 80 && code <= 82) return '🌧️';
  if (code >= 85 && code <= 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

const SECTION_ICONS: Record<string, string> = {
  my_focus: '🎯', dyno_focus: '🦕', calendar: '📅', weather: '🌤️',
  reminders: '⏰', if_time: '📋',
};

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

// ── Morning briefing (agent_briefings + captured actions + weather widget) ──

export const BriefingStep: React.FC<{ userId: string; location: TvLocation }> = ({ userId, location }) => {
  const today = etDate();
  const [briefing, setBriefing] = useState<any>(null);
  const [captured, setCaptured] = useState<any[]>([]);
  const [wx, setWx] = useState<{ temp: number; code: number; hi: number; lo: number } | null>(null);
  const loc = location || DEFAULT_LOCATION;

  useEffect(() => {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`)
      .then(r => r.json())
      .then(j => setWx({ temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]) }))
      .catch(() => {});
  }, [loc.lat, loc.lon]);

  useEffect(() => {
    (async () => {
      const [{ data: b }, { data: c }] = await Promise.all([
        supabase.from('agent_briefings').select('headline,body').eq('kind', 'morning').eq('for_date', today).order('generated_at', { ascending: false }).limit(1).single(),
        supabase.from('morning_flow_actions').select('description').eq('user_id', userId).eq('date', today).order('created_at', { ascending: true }),
      ]);
      if (b) setBriefing(b);
      if (c) setCaptured(c);
    })();
  }, [userId, today]);

  const sections = briefing?.body?.sections || [];

  return (
    <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {briefing?.headline && (
        <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.2, marginBottom: 8 }}>{briefing.headline}</div>
      )}
      <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0 }}>
        {/* Sections */}
        <div style={{ flex: 1.5, overflow: 'auto' }}>
          {sections.map((s: any, i: number) => {
            const icon = SECTION_ICONS[s.kind] || '';
            return (
              <div key={i} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 6 }}>
                  {icon} {s.label}
                </div>
                {s.summary && (
                  <div style={{ fontSize: 22, color: C.dim, fontStyle: 'italic', marginBottom: 6 }}>{s.summary}</div>
                )}
                {s.items.map((item: any, j: number) => (
                  <div key={j} style={{ fontSize: 28, color: C.text, padding: '3px 0', lineHeight: 1.3 }}>
                    · {typeof item === 'string' ? item : (item.ask || JSON.stringify(item))}
                  </div>
                ))}
              </div>
            );
          })}
          {captured.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 6 }}>
                📝 Captured
              </div>
              {captured.map((c: any, j: number) => (
                <div key={j} style={{ fontSize: 28, color: C.text, padding: '3px 0' }}>· {c.description}</div>
              ))}
            </div>
          )}
        </div>
        {/* Weather quick-view widget */}
        {wx && (
          <div style={{ flex: 0.55, background: C.panel, borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontSize: 64 }}>{BFWX_ICON(wx.code)}</div>
            <div style={{ fontSize: 56, fontWeight: 700 }}>{wx.temp}°</div>
            <div style={{ fontSize: 24, color: C.dim, marginTop: 4 }}>H {wx.hi}° · L {wx.lo}°</div>
            <div style={{ fontSize: 20, color: C.dim, marginTop: 4 }}>{loc.name}</div>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Your tasks (Harry) ──────────────────────────────────────────────────────

export const TasksStep: React.FC<{ userId: string }> = ({ userId }) => {
  const [tasks, setTasks] = useState<any[] | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('tasks')
        .select('id,title,status,priority,due_date,tags,assignee')
        .eq('user_id', userId).eq('assignee', 'harry').in('status', ['pending', 'blocked'])
        .order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false });
      setTasks(data || []);
    })();
  }, [userId]);

  if (!tasks) return <Empty>Loading tasks…</Empty>;
  if (!tasks.length) return <Empty>No open tasks 🎉</Empty>;

  return (
    <div style={{ flex: 1, overflow: 'auto' }}>
      <TaskGrid count={tasks.length}>
        {tasks.map(t => <TaskRow key={t.id} task={t} density="tv" focused={false} />)}
      </TaskGrid>
    </div>
  );
};

// ── Dyno's tasks ────────────────────────────────────────────────────────────

export const DynoTasksStep: React.FC<{ userId: string }> = ({ userId }) => {
  const [tasks, setTasks] = useState<any[] | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('tasks')
        .select('id,title,status,priority,due_date,tags,assignee')
        .eq('user_id', userId).eq('assignee', 'dyno').in('status', ['pending', 'blocked'])
        .order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false });
      setTasks(data || []);
    })();
  }, [userId]);

  if (!tasks) return <Empty>Loading…</Empty>;
  if (!tasks.length) return <Empty>Dyno has nothing queued</Empty>;

  return (
    <div style={{ flex: 1, overflow: 'auto' }}>
      <TaskGrid count={tasks.length}>
        {tasks.map(t => <TaskRow key={t.id} task={t} density="tv" focused={false} />)}
      </TaskGrid>
    </div>
  );
};

// ── Plan: calendar + workout ────────────────────────────────────────────────

export const PlanStep: React.FC<{ userId: string }> = ({ userId }) => {
  const [events, setEvents] = useState<any[] | null>(null);
  const [workout, setWorkout] = useState<any | null | undefined>(undefined);
  const today = etDate();

  useEffect(() => {
    (async () => {
      const from = new Date(Date.now() - 36 * 3600e3).toISOString();
      const to = new Date(Date.now() + 36 * 3600e3).toISOString();
      const [ev, wo] = await Promise.all([
        supabase.from('calendar_events').select('id,title,start_time,end_time,all_day,location').eq('user_id', userId).gte('start_time', from).lte('start_time', to).order('start_time'),
        supabase.from('workouts').select('id,name,activity_type,duration_min').eq('user_id', userId).eq('date', today).limit(1),
      ]);
      setEvents((ev.data || []).filter((e: any) => etDate(new Date(e.start_time)) === today));
      setWorkout((wo.data && wo.data[0]) || null);
    })();
  }, [userId, today]);

  if (!events || workout === undefined) return <Empty>Loading your day…</Empty>;

  return (
    <div style={{ display: 'flex', gap: 32, height: '100%' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 12 }}>📅 CALENDAR</div>
        {events.length === 0 && <div style={{ fontSize: 34, color: C.dim }}>Nothing on the calendar today</div>}
        {events.slice(0, 10).map(e => (
          <Row key={e.id} right={e.all_day || (new Date(e.end_time).getTime() - new Date(e.start_time).getTime() >= 23 * 3600e3) ? 'all day' : fmtTime(e.start_time)}>
            {e.title}{e.location ? <span style={{ color: C.dim, fontSize: 26 }}> · {e.location}</span> : ''}
          </Row>
        ))}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 12 }}>💪 WORKOUT</div>
        <Row right={workout ? '✓ set' : 'not set'}>
          {workout ? (workout.name || workout.activity_type || 'Workout') : 'No workout planned'}
          {workout?.duration_min ? <span style={{ color: C.dim, fontSize: 26 }}> · {workout.duration_min}m</span> : ''}
        </Row>
      </div>
    </div>
  );
};

// ── Check-in: daily vitals ──────────────────────────────────────────────────

const VITAL_LABELS: Record<string, { label: string; icon: string; goodLow: boolean }> = {
  shoulder: { label: 'Shoulder', icon: '🦾', goodLow: true },
  sleep: { label: 'Sleep', icon: '😴', goodLow: false },
  energy: { label: 'Energy', icon: '⚡', goodLow: false },
  mood: { label: 'Mood', icon: '😊', goodLow: false },
  soreness: { label: 'Soreness', icon: '💪', goodLow: true },
};

export const CheckInStep: React.FC<{ userId: string }> = ({ userId }) => {
  const today = etDate();
  const [vitals, setVitals] = useState<Record<string, number>>({});

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('daily_vitals').select('*').eq('user_id', userId).eq('date', today).single();
      if (data) {
        const m: Record<string, number> = {};
        for (const k of Object.keys(VITAL_LABELS)) {
          if (typeof data[k] === 'number') m[k] = data[k];
        }
        setVitals(m);
      }
    })();
  }, [userId, today]);

  const keys = Object.keys(VITAL_LABELS);
  const hasAny = keys.some(k => vitals[k] != null);

  if (!hasAny) return <Empty>No check-in data yet for today</Empty>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, justifyContent: 'center' }}>
      {keys.filter(k => vitals[k] != null).map(k => {
        const v = vitals[k];
        const info = VITAL_LABELS[k];
        const eff = info.goodLow ? 6 - v : v;
        const color = eff >= 4 ? C.good : eff === 3 ? C.warn : C.bad;
        const barW = `${(v / 5) * 100}%`;
        return (
          <div key={k} style={{ background: C.panel, borderRadius: 14, padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ fontSize: 36, width: 56, textAlign: 'center' }}>{info.icon}</div>
            <div style={{ fontSize: 32, fontWeight: 600, width: 160 }}>{info.label}</div>
            <div style={{ flex: 1, height: 16, background: C.panel2, borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ width: barW, height: '100%', background: color, borderRadius: 8, transition: 'width 0.5s' }} />
            </div>
            <div style={{ fontSize: 36, fontWeight: 700, color, width: 60, textAlign: 'right' }}>{v}/5</div>
          </div>
        );
      })}
    </div>
  );
};

// ── Questions: uncategorized $ + open tasks + Dyno observations ────────────

export const QuestionsStep: React.FC<{ userId: string }> = ({ userId }) => {
  const [txns, setTxns] = useState<any[] | null>(null);
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [obs, setObs] = useState<any[] | null>(null);

  useEffect(() => {
    (async () => {
      const [txnRes, taskRes, obsRes] = await Promise.all([
        supabase.from('financial_transactions')
          .select('name,amount,date,custom_category')
          .eq('user_id', userId)
          .or('custom_category.is.null,custom_category.ilike.uncategorized')
          .order('date', { ascending: false })
          .limit(10),
        supabase.from('tasks')
          .select('id,title,status,priority,due_date,assignee')
          .eq('user_id', userId)
          .not('status', 'in', '(completed,cancelled,archived)')
          .order('priority', { ascending: true })
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(10),
        supabase.from('agent_observations')
          .select('title,body,kind,category,created_at,acknowledged_at,dismissed_at,pinned')
          .eq('user_id', userId)
          .eq('status', 'active')
          .is('dismissed_at', null)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);
      setTxns(txnRes.data || []);
      setTasks(taskRes.data || []);
      setObs(obsRes.data || []);
    })();
  }, [userId]);

  if (txns === null || tasks === null || obs === null) return <Empty>Loading…</Empty>;
  if (txns.length === 0 && tasks.length === 0 && obs.length === 0) {
    return <Empty>Nothing pending — everything is tidy 🎉</Empty>;
  }

  return (
    <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0 }}>
      {/* Open Tasks */}
      <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 4 }}>
          📋 Open Tasks {tasks.length > 0 ? `(${tasks.length})` : ''}
        </div>
        {tasks.length === 0 && <div style={{ fontSize: 26, color: C.dim }}>No open tasks</div>}
        <TaskGrid count={tasks.length}>
          {tasks.map(t => <TaskRow key={t.id} task={t} density="tv" focused={false} />)}
        </TaskGrid>
      </div>

      {/* Right panel: Transactions + Observations */}
      <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {/* Uncategorized Transactions */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 6 }}>
            🧾 Uncategorized {txns.length > 0 ? `(${txns.length})` : ''}
          </div>
          {txns.length === 0 && <div style={{ fontSize: 26, color: C.dim }}>All categorized</div>}
          {txns.map((t: any, j: number) => (
            <div key={j} style={{ fontSize: 26, color: C.text, padding: '4px 0', lineHeight: 1.3, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 12 }}>
                {t.name || t.description || '(no name)'}
              </span>
              <span style={{ color: C.dim, flexShrink: 0 }}>
                {new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${Math.abs(t.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
              </span>
            </div>
          ))}
        </div>

        {/* Dyno's Observations */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 24, color: C.accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 6 }}>
            🦕 Observations {obs.length > 0 ? `(${obs.length})` : ''}
          </div>
          {obs.length === 0 && <div style={{ fontSize: 26, color: C.dim }}>No pending observations</div>}
          {obs.map((o: any, j: number) => (
            <div key={j} style={{ fontSize: 26, color: C.text, padding: '4px 0', lineHeight: 1.3 }}>
              · {o.title || o.body || o.observation || '(untitled)'}
              {o.category && <span style={{ color: C.dim, fontSize: 22, marginLeft: 8 }}>[{o.category}]</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ── Journal ─────────────────────────────────────────────────────────────────

export const JournalStep: React.FC<{ userId: string }> = ({ userId }) => {
  const today = etDate();
  const [hasJournal, setHasJournal] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('journal_entries').select('id').eq('user_id', userId).eq('date', today).limit(1);
      setHasJournal((data && data.length > 0) || false);
    })();
  }, [userId, today]);

  if (hasJournal === null) return <Empty>Checking…</Empty>;

  return (
    <div style={{ margin: 'auto', textAlign: 'center' }}>
      <div style={{ fontSize: 56, fontWeight: 700, marginBottom: 16 }}>
        {hasJournal ? '📝 Journal Complete' : '📓 No Journal Today'}
      </div>
      <div style={{ fontSize: 30, color: C.dim }}>
        {hasJournal ? 'You wrote today — great job!' : 'Want to journal? Tell Dyno to start.'}
      </div>
    </div>
  );
};
