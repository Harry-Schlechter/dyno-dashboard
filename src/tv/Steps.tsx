import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C, Row, Empty, Card, SectionLabel } from './ui';
import TaskRow, { TaskGrid } from '../components/tasks/TaskRow';
import { TvLocation, etDate } from './useTvState';
import WeatherCard from './Weather';

// ── Live data helper ────────────────────────────────────────────────────────
// Every slide re-reads on a short poll and on realtime changes. Realtime only fires for tables that are in the
// supabase_realtime publication; the poll is the guaranteed path. A failed load keeps the last good data.

let chanSeq = 0;

function useLive<T>(userId: string, tables: string[], pollMs: number, load: () => Promise<T>): T | null {
  const [data, setData] = useState<T | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const key = tables.join(',');

  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const next = await loadRef.current();
        if (alive) setData(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch (_) { /* keep last good data */ }
    };
    run();
    const poll = setInterval(run, pollMs);
    const ch = supabase.channel(`tvlive_${++chanSeq}`);
    key.split(',').forEach(table =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` }, () => { run(); }));
    ch.subscribe();
    return () => { alive = false; clearInterval(poll); supabase.removeChannel(ch); };
  }, [userId, pollMs, key]);

  return data;
}

function rows(res: { data: any; error: any }): any[] {
  if (res.error) throw res.error;
  return res.data || [];
}

const dayOffset = (n: number) => etDate(new Date(Date.now() + n * 86400e3));

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

const clamp2: React.CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };

async function loadTodayEvents(userId: string, today: string) {
  const from = new Date(Date.now() - 36 * 3600e3).toISOString();
  const to = new Date(Date.now() + 36 * 3600e3).toISOString();
  const ev = rows(await supabase.from('calendar_events')
    .select('id,title,start_time,end_time,all_day,location')
    .eq('user_id', userId).gte('start_time', from).lte('start_time', to).order('start_time'));
  return ev.filter((e: any) => etDate(new Date(e.start_time)) === today);
}

const isAllDay = (e: any) =>
  e.all_day || new Date(e.end_time).getTime() - new Date(e.start_time).getTime() >= 23 * 3600e3;

const EventRows: React.FC<{ events: any[] }> = ({ events }) => (
  <>
    {events.length === 0 && <div style={{ fontSize: 30, color: C.dim }}>Nothing on the calendar today</div>}
    {events.slice(0, 10).map(e => (
      <Row key={e.id} right={isAllDay(e) ? 'all day' : fmtTime(e.start_time)}>
        {e.title}{e.location ? <span style={{ color: C.dim, fontSize: 24 }}> · {e.location}</span> : ''}
      </Row>
    ))}
  </>
);

// ── 1. Today: weather, calendar, recovery/sleep, forecast + insights, filed list ──

const BAND_COLOR: Record<string, string> = { green: C.good, yellow: C.warn, red: C.bad };
const SEV_COLOR: Record<string, string> = { high: C.bad, critical: C.bad, medium: C.warn, low: C.accent };
const METRIC_LABEL: Record<string, string> = { train_day: 'Train day', recovery_band: 'Recovery', sleep_hours: 'Sleep' };
const FORECAST_METRICS = Object.keys(METRIC_LABEL);

const KIND_LABEL: Record<string, string> = {
  calendar_added: 'Calendar', calendar_deleted: 'Calendar', calendar_moved: 'Calendar',
  task_added: 'Task', task_updated: 'Task', task_completed: 'Task', queued_task: 'Dyno task',
  checkin: 'Check-in', reminder_added: 'Reminder', meal_logged: 'Meal', drink_logged: 'Drink',
  journal: 'Journal', note: 'Note', finance_note: 'Finance', other: 'Filed',
};

export const TodayStep: React.FC<{ userId: string; location: TvLocation }> = ({ userId, location }) => {
  const today = etDate();

  const day = useLive(userId, ['calendar_events', 'recovery_scores', 'sleep', 'agent_observations', 'predictions'], 8000, async () => {
    const [events, rec, slp, obs, preds] = await Promise.all([
      loadTodayEvents(userId, today),
      supabase.from('recovery_scores')
        .select('score,band,hrv_rmssd,hrv_baseline,resting_hr,rhr_baseline,flags')
        .eq('user_id', userId).eq('date', today).limit(1),
      supabase.from('sleep')
        .select('hours,efficiency_pct,deep_sleep_min,rem_sleep_min')
        .eq('user_id', userId).eq('date', today).limit(1),
      supabase.from('agent_observations')
        .select('id,title,kind,severity,pinned,expires_at,created_at')
        .eq('user_id', userId).eq('status', 'active').is('dismissed_at', null).neq('kind', 'forecast')
        .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(15),
      supabase.from('predictions')
        .select('metric,predicted,made_on,target_date')
        .eq('user_id', userId).is('scored_at', null).gte('made_on', dayOffset(-3))
        .order('made_on', { ascending: false }).limit(30),
    ]);
    const nowIso = new Date().toISOString();
    const seen = new Set<string>();
    const forecast = rows(preds).filter((p: any) => {
      if (!FORECAST_METRICS.includes(p.metric) || seen.has(p.metric)) return false;
      seen.add(p.metric);
      return true;
    }).sort((a: any, b: any) => FORECAST_METRICS.indexOf(a.metric) - FORECAST_METRICS.indexOf(b.metric));
    return {
      events,
      rec: rows(rec)[0] || null,
      slp: rows(slp)[0] || null,
      insights: rows(obs).filter((o: any) => !o.expires_at || o.expires_at > nowIso).slice(0, 4),
      forecast,
    };
  });

  const filed = useLive(userId, ['morning_flow_actions'], 4000, async () =>
    rows(await supabase.from('morning_flow_actions')
      .select('id,kind,summary,created_at')
      .eq('user_id', userId).eq('date', today).order('created_at', { ascending: false })));

  const rec = day?.rec;
  const slp = day?.slp;
  const bandColor = rec ? BAND_COLOR[rec.band] || C.text : C.dim;
  const flags: string[] = (rec?.flags || []).map((f: string) => f.replace(/_/g, ' '));

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1.1fr 0.85fr', gap: 20 }}>
      {/* Weather + recovery/sleep */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minHeight: 0 }}>
        <Card><WeatherCard loc={location} /></Card>
        <Card style={{ flex: 1 }}>
          <SectionLabel>🫀 Recovery & sleep</SectionLabel>
          {!day && <div style={{ fontSize: 28, color: C.dim }}>Loading…</div>}
          {day && !rec && !slp && <div style={{ fontSize: 28, color: C.dim }}>No recovery or sleep data yet today</div>}
          {rec && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
              <div style={{ fontSize: 88, fontWeight: 800, lineHeight: 1, color: bandColor }}>{rec.score}</div>
              <div style={{ fontSize: 32, color: bandColor, textTransform: 'capitalize' }}>{rec.band}</div>
            </div>
          )}
          {rec && (
            <div style={{ fontSize: 26, color: C.dim, marginTop: 8, lineHeight: 1.4 }}>
              {rec.hrv_rmssd != null && <>HRV {Math.round(rec.hrv_rmssd)} ms{rec.hrv_baseline != null ? ` (base ${Math.round(rec.hrv_baseline)})` : ''} · </>}
              {rec.resting_hr != null && <>RHR {Math.round(rec.resting_hr)}{rec.rhr_baseline != null ? ` (base ${Math.round(rec.rhr_baseline)})` : ''}</>}
            </div>
          )}
          {flags.length > 0 && <div style={{ fontSize: 24, color: C.warn, marginTop: 6 }}>⚠ {flags.join(' · ')}</div>}
          {slp && (
            <div style={{ fontSize: 30, marginTop: 14 }}>
              😴 {slp.hours}h
              <span style={{ color: C.dim, fontSize: 26 }}>
                {slp.efficiency_pct != null ? ` · ${Math.round(slp.efficiency_pct)}% eff` : ''}
                {slp.deep_sleep_min != null ? ` · deep ${slp.deep_sleep_min}m` : ''}
                {slp.rem_sleep_min != null ? ` · REM ${slp.rem_sleep_min}m` : ''}
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* Calendar + forecast + insights */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minHeight: 0 }}>
        <Card style={{ flex: 1 }}>
          <SectionLabel>📅 Calendar</SectionLabel>
          {day ? <EventRows events={day.events} /> : <div style={{ fontSize: 28, color: C.dim }}>Loading…</div>}
        </Card>
        <Card style={{ flex: '0 0 auto' }}>
          <SectionLabel>🔮 Forecast & insights</SectionLabel>
          {day && day.forecast.length === 0 && day.insights.length === 0 && (
            <div style={{ fontSize: 28, color: C.dim }}>Nothing flagged</div>
          )}
          {day && day.forecast.length > 0 && (
            <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', marginBottom: 10 }}>
              {day.forecast.map((p: any) => (
                <div key={p.metric} style={{ fontSize: 28 }}>
                  <span style={{ color: C.dim }}>{METRIC_LABEL[p.metric] || p.metric}: </span>{p.predicted}
                </div>
              ))}
            </div>
          )}
          {day?.insights.map((o: any) => (
            <div key={o.id} style={{ fontSize: 26, lineHeight: 1.3, padding: '4px 0', display: 'flex', gap: 12 }}>
              <span style={{ color: SEV_COLOR[o.severity] || C.dim }}>●</span>
              <span style={clamp2}>{o.title}</span>
            </div>
          ))}
        </Card>
      </div>

      {/* Filed this morning */}
      <Card style={{ display: 'flex', flexDirection: 'column' }}>
        <SectionLabel>📝 Filed this morning</SectionLabel>
        {!filed && <div style={{ fontSize: 28, color: C.dim }}>Loading…</div>}
        {filed && filed.length === 0 && <div style={{ fontSize: 28, color: C.dim }}>Nothing filed yet</div>}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {filed?.map((a: any) => (
            <div key={a.id} style={{ padding: '6px 0', borderBottom: `1px solid ${C.panel2}` }}>
              <div style={{ fontSize: 20, color: C.dim }}>{fmtTime(a.created_at)} · {KIND_LABEL[a.kind] || a.kind}</div>
              <div style={{ fontSize: 26, lineHeight: 1.25, ...clamp2 }}>{a.summary}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ── 2 + 3. Tasks (Harry / Dyno) ─────────────────────────────────────────────

const TaskList: React.FC<{ userId: string; assignee: 'harry' | 'dyno'; empty: string }> = ({ userId, assignee, empty }) => {
  const tasks = useLive(userId, ['tasks'], 5000, async () =>
    rows(await supabase.from('tasks')
      .select('id,title,status,priority,due_date,tags,assignee')
      .eq('user_id', userId).eq('assignee', assignee).in('status', ['pending', 'blocked'])
      .order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false })));

  if (!tasks) return <Empty>Loading…</Empty>;
  if (!tasks.length) return <Empty>{empty}</Empty>;
  return (
    <div style={{ flex: 1, overflow: 'hidden' }}>
      <TaskGrid count={tasks.length}>
        {tasks.map((t: any) => <TaskRow key={t.id} task={t} density="tv" focused={false} />)}
      </TaskGrid>
    </div>
  );
};

export const TasksStep: React.FC<{ userId: string }> = ({ userId }) => (
  <TaskList userId={userId} assignee="harry" empty="No open tasks 🎉" />
);

export const DynoTasksStep: React.FC<{ userId: string }> = ({ userId }) => (
  <TaskList userId={userId} assignee="dyno" empty="Dyno has nothing queued" />
);

// ── 4. Plan: calendar + workout ─────────────────────────────────────────────

export const PlanStep: React.FC<{ userId: string }> = ({ userId }) => {
  const today = etDate();
  const plan = useLive(userId, ['calendar_events', 'workouts'], 5000, async () => {
    const [events, wo] = await Promise.all([
      loadTodayEvents(userId, today),
      supabase.from('workouts').select('id,name,activity_type,duration_min').eq('user_id', userId).eq('date', today).limit(1),
    ]);
    return { events, workout: rows(wo)[0] || null };
  });

  if (!plan) return <Empty>Loading your day…</Empty>;
  const { events, workout } = plan;

  return (
    <div style={{ display: 'flex', gap: 32, height: '100%' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 12 }}>📅 CALENDAR</div>
        <EventRows events={events} />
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

// ── 5. Open Questions: computed from live data, only what is genuinely open ─

const CHECKINS = [
  { kind: 'shoulder', label: 'Shoulder', icon: '🦾', goodLow: true },
  { kind: 'soreness', label: 'Soreness', icon: '💪', goodLow: true },
  { kind: 'sleep_feel', label: 'Sleep feel', icon: '😴', goodLow: false },
  { kind: 'energy', label: 'Energy', icon: '⚡', goodLow: false },
  { kind: 'mood', label: 'Mood', icon: '😊', goodLow: false },
];

// A journal row counts only if it holds something other than "(auto: ...)" analysis sections.
const hasRealEntry = (text: string | null): boolean => {
  const t = (text || '').trim();
  if (!t) return false;
  const headers = t.split('\n').filter(l => /^##\s/.test(l));
  return headers.length === 0 || headers.some(l => !/\(auto/i.test(l));
};

const money = (n: number) => {
  const a = Math.abs(n || 0);
  return '$' + a.toLocaleString('en-US', { maximumFractionDigits: a < 100 ? 2 : 0 });
};
const shortDate = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export const OpenQuestionsStep: React.FC<{ userId: string }> = ({ userId }) => {
  const q = useLive(userId, ['tv_checkins', 'financial_transactions', 'workouts', 'meals', 'journal_entries', 'tasks'], 6000, async () => {
    const today = etDate();
    const yday = dayOffset(-1);
    const [ci, tx, wo, meals, jr, od] = await Promise.all([
      supabase.from('tv_checkins').select('kind,value').eq('user_id', userId).eq('date', today),
      supabase.from('financial_transactions')
        .select('id,description,merchant_name,amount,date')
        .eq('user_id', userId).or('custom_category.is.null,custom_category.ilike.uncategorized')
        .order('date', { ascending: false }),
      supabase.from('workouts')
        .select('id,name,date,duration_min,avg_hr')
        .eq('user_id', userId).eq('review_status', 'needs_review').gte('date', yday).order('date', { ascending: false }),
      supabase.from('meals').select('id').eq('user_id', userId).eq('date', yday).limit(1),
      supabase.from('journal_entries').select('date,raw_text').eq('user_id', userId).gte('date', dayOffset(-3)),
      supabase.from('tasks')
        .select('id,title,due_date')
        .eq('user_id', userId).eq('assignee', 'harry').not('status', 'in', '(completed,cancelled,archived)').lt('due_date', today)
        .order('due_date', { ascending: true }),
    ]);
    const scores: Record<string, number> = {};
    rows(ci).forEach((r: any) => { if (typeof r.value?.score === 'number') scores[r.kind] = r.value.score; });
    const real = rows(jr).filter((r: any) => hasRealEntry(r.raw_text));
    return {
      scores,
      txns: rows(tx),
      workouts: rows(wo),
      noMeals: rows(meals).length === 0,
      journalOpen: !real.some((r: any) => r.date === yday || r.date === today),
      journalStale: real.length === 0,
      overdue: rows(od),
    };
  });

  if (!q) return <Empty>Loading…</Empty>;

  const missing = CHECKINS.filter(c => q.scores[c.kind] == null).length;
  const others: React.ReactNode[] = [];

  if (q.journalOpen) others.push(
    <Card key="journal">
      <div style={{ fontSize: 34, fontWeight: 600 }}>📓 Journal</div>
      {q.journalStale && <div style={{ fontSize: 24, color: C.dim, marginTop: 4 }}>No entry in 3+ days</div>}
    </Card>,
  );
  if (q.txns.length) others.push(
    <Card key="txns">
      <SectionLabel>🧾 Transactions to look at ({q.txns.length})</SectionLabel>
      <div style={{ columnCount: q.txns.length > 12 ? 3 : q.txns.length > 6 ? 2 : 1, columnGap: 28 }}>
        {q.txns.map((t: any) => (
          <div key={t.id} style={{ fontSize: 24, padding: '3px 0', display: 'flex', justifyContent: 'space-between', gap: 12, breakInside: 'avoid' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.merchant_name || t.description || '(no name)'}</span>
            <span style={{ color: C.dim, flexShrink: 0 }}>{shortDate(t.date)} · {money(t.amount)}</span>
          </div>
        ))}
      </div>
    </Card>,
  );
  if (q.workouts.length) others.push(
    <Card key="workouts">
      <SectionLabel>🏃 Workouts to classify</SectionLabel>
      {q.workouts.map((w: any) => (
        <div key={w.id} style={{ fontSize: 28, padding: '3px 0' }}>
          {shortDate(w.date)}
          <span style={{ color: C.dim, fontSize: 24 }}>
            {w.duration_min ? ` · ${w.duration_min} min` : ''}{w.avg_hr ? ` · avg HR ${Math.round(w.avg_hr)}` : ''}
          </span>
        </div>
      ))}
    </Card>,
  );
  if (q.noMeals) others.push(
    <Card key="meals"><div style={{ fontSize: 32 }}>🍽️ No meals logged yesterday</div></Card>,
  );
  if (q.overdue.length) others.push(
    <Card key="overdue">
      <SectionLabel>⏰ Overdue tasks ({q.overdue.length})</SectionLabel>
      <div style={{ columnCount: q.overdue.length > 6 ? 2 : 1, columnGap: 28 }}>
        {q.overdue.map((t: any) => (
          <div key={t.id} style={{ fontSize: 26, padding: '3px 0', display: 'flex', justifyContent: 'space-between', gap: 12, breakInside: 'avoid' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
            <span style={{ color: C.bad, flexShrink: 0 }}>{shortDate(t.due_date)}</span>
          </div>
        ))}
      </div>
    </Card>,
  );

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20 }}>
      <Card style={{ flex: '0 0 560px' }}>
        <SectionLabel>Check-in</SectionLabel>
        {CHECKINS.map(c => {
          const v = q.scores[c.kind];
          const done = v != null;
          const eff = done ? (c.goodLow ? 6 - v : v) : 0;
          const color = !done ? C.dim : eff >= 4 ? C.good : eff === 3 ? C.warn : C.bad;
          return (
            <div key={c.kind} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', fontSize: 32 }}>
              <div style={{ width: 40, textAlign: 'center' }}>{c.icon}</div>
              <div style={{ flex: 1 }}>{c.label}</div>
              <div style={{ color, fontWeight: 700 }}>
                {done ? `✓ ${v}/5${c.goodLow && v === 1 ? ' none' : ''}` : '○ open'}
              </div>
            </div>
          );
        })}
      </Card>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
        {others.length > 0 ? others : (
          <Empty>
            <div style={{ fontSize: 56, color: C.good, fontWeight: 700 }}>✓</div>
            <div style={{ fontSize: 40, color: C.text, marginTop: 8 }}>{missing === 0 ? 'All clear — nothing open' : 'Nothing else open'}</div>
          </Empty>
        )}
      </div>
    </div>
  );
};
