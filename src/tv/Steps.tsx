import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C, Row, Empty } from './ui';
import { useRemote } from './remote';
import { TvLocation, DEFAULT_LOCATION, etDate, logTvEvent } from './useTvState';

interface StepProps { userId: string; onAnswered: () => void }

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

/** Clamp-move a focus index with up/down. */
function useFocusList(n: number) {
  const [i, setI] = useState(0);
  useEffect(() => { setI(x => Math.min(x, Math.max(0, n - 1))); }, [n]);
  const move = (a: string) => {
    if (a === 'up') setI(x => Math.max(0, x - 1));
    if (a === 'down') setI(x => Math.min(Math.max(0, n - 1), x + 1));
  };
  const reset = () => setI(0);
  return [i, move, reset] as const;
}

// Action labels for the per-task submenu.
const TASK_ACTIONS = ['Mark complete', 'Work on today', 'Brief me on this', 'Dyno handles'] as const;
const WIN = 9; // max visible task rows

// ── My tasks ────────────────────────────────────────────────────────────────
export const TasksStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [mode, setMode] = useState<'list' | 'action'>('list');
  const [listFocus, moveList] = useFocusList(tasks?.length || 0);
  const [actionFocus, moveAction, resetAction] = useFocusList(TASK_ACTIONS.length);
  const today = etDate();

  const load = useCallback(async () => {
    const { data } = await supabase.from('tasks').select('id,title,status,priority,due_date,tags')
      .eq('user_id', userId).neq('status', 'completed').neq('status', 'cancelled')
      .order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false });
    setTasks(data || []);
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  useRemote(async a => {
    if (!tasks) return;
    if (mode === 'list') {
      if (a === 'select' && tasks[listFocus]) { resetAction(); setMode('action'); return; }
      moveList(a);
      return;
    }
    // action submenu
    if (a === 'back') { setMode('list'); return; }
    if (a === 'select') {
      const t = tasks[listFocus];
      if (!t) { setMode('list'); return; }
      switch (actionFocus) {
        case 0: // complete
          await supabase.from('tasks').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', t.id).eq('user_id', userId);
          await logTvEvent(userId, 'task_completed', { id: t.id, title: t.title });
          break;
        case 1: // work on today
          await supabase.from('tasks').update({ due_date: today }).eq('id', t.id).eq('user_id', userId);
          await logTvEvent(userId, 'task_work_today', { id: t.id, title: t.title });
          break;
        case 2: // brief me
          await logTvEvent(userId, 'task_brief_requested', { id: t.id, title: t.title });
          break;
        case 3: { // dyno handles — add 'dyno' tag
          const cur = Array.isArray(t.tags) ? t.tags : [];
          const next = cur.includes('dyno') ? cur : [...cur, 'dyno'];
          await supabase.from('tasks').update({ tags: next }).eq('id', t.id).eq('user_id', userId);
          await logTvEvent(userId, 'task_dyno_assigned', { id: t.id, title: t.title });
          break;
        }
      }
      onAnswered(); load(); setMode('list');
      return;
    }
    moveAction(a);
  });

  if (!tasks) return <Empty>Loading tasks…</Empty>;
  if (!tasks.length) return <Empty>No open tasks 🎉<div style={{ fontSize: 26, marginTop: 12 }}>Tell Dyno: "add task …"</div></Empty>;

  if (mode === 'action') {
    const t = tasks[listFocus];
    return (
      <div>
        <div style={{ fontSize: 38, fontWeight: 600, marginBottom: 20 }}>{t?.title}</div>
        {TASK_ACTIONS.map((label, k) => <Row key={label} focused={k === actionFocus}>{label}</Row>)}
        <div style={{ fontSize: 24, color: C.dim, marginTop: 8 }}>↑↓ · Select = do it · Back = cancel</div>
      </div>
    );
  }

  const offset = Math.max(0, Math.min(listFocus - 3, tasks.length - WIN));
  const visible = tasks.slice(offset, offset + WIN);
  return (
    <div>
      {visible.map((t, k) => {
        const absIdx = offset + k;
        const isDyno = Array.isArray(t.tags) && t.tags.includes('dyno');
        const overdue = t.due_date && t.due_date < today;
        const dueToday = t.due_date === today;
        return (
          <Row key={t.id} focused={absIdx === listFocus}
            right={overdue ? <span style={{ color: C.bad }}>overdue</span> : dueToday ? <span style={{ color: C.warn }}>today</span> : t.due_date || ''}>
            <span style={{ fontSize: 20, color: isDyno ? C.accent : C.dim, marginRight: 10 }}>{isDyno ? 'DYNO' : 'YOU'}</span>{t.title}
          </Row>
        );
      })}
      {tasks.length > WIN && <div style={{ fontSize: 24, color: C.dim, textAlign: 'center', marginTop: 4 }}>{listFocus + 1} / {tasks.length}</div>}
      <div style={{ fontSize: 24, color: C.dim, marginTop: 8 }}>↑↓ navigate · Select = actions · → next</div>
    </div>
  );
};

// ── Dyno's tasks ────────────────────────────────────────────────────────────
export const DynoTasksStep: React.FC<StepProps> = ({ userId }) => {
  const [items, setItems] = useState<{ key: string; text: string; sub: string }[] | null>(null);
  useEffect(() => {
    (async () => {
      const recent = new Date(Date.now() - 3 * 864e5).toISOString(); // old never-closed items are noise
      const [q, aq] = await Promise.all([
        supabase.from('agent_queue').select('id,title,agent_id,status,dismissed_at,completed_at').eq('user_id', userId).is('completed_at', null).is('dismissed_at', null).gte('created_at', recent).order('created_at', { ascending: false }).limit(8),
        supabase.from('agent_task_queue').select('id,prompt,assignee_agent,status').eq('user_id', userId).eq('status', 'pending').gte('created_at', recent).order('created_at', { ascending: false }).limit(8),
      ]);
      const a = (q.data || []).map((r: any) => ({ key: 'q' + r.id, text: r.title, sub: r.agent_id || '' }));
      const b = (aq.data || []).map((r: any) => ({ key: 't' + r.id, text: String(r.prompt || '').slice(0, 90), sub: r.assignee_agent || '' }));
      setItems([...a, ...b].slice(0, 8));
    })();
  }, [userId]);
  if (!items) return <Empty>Loading…</Empty>;
  if (!items.length) return <Empty>Dyno has nothing queued right now</Empty>;
  return <div>{items.map(it => <Row key={it.key} right={it.sub}>{it.text}</Row>)}</div>;
};

// ── Plan the day: calendar + workout + stretches ────────────────────────────
export const PlanStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const [events, setEvents] = useState<any[] | null>(null);
  const [workout, setWorkout] = useState<any | null | undefined>(undefined);
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const today = etDate();
  const actions = useMemo(() => [
    ...(workout === null ? [{ k: 'workout_plan', label: 'Have Dyno plan today’s workout' }] : []),
    { k: 'stretches', label: 'Get today’s stretches (shoulder-friendly)' },
  ], [workout]);
  const [focus, move] = useFocusList(actions.length);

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

  useRemote(async a => {
    if (a === 'select') {
      const act = actions[focus];
      if (act && !requested[act.k]) {
        await logTvEvent(userId, act.k + '_requested', { date: today });
        setRequested(r => ({ ...r, [act.k]: true })); onAnswered();
      }
    } else move(a);
  });

  if (!events || workout === undefined) return <Empty>Loading your day…</Empty>;
  return (
    <div style={{ display: 'flex', gap: 32, height: '100%' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 12 }}>CALENDAR</div>
        {events.length === 0 && <div style={{ fontSize: 34, color: C.dim }}>Nothing on the calendar today</div>}
        {events.slice(0, 7).map(e => <Row key={e.id} right={e.all_day || (new Date(e.end_time).getTime() - new Date(e.start_time).getTime() >= 23 * 3600e3) ? 'all day' : fmtTime(e.start_time)}>
            {e.title}{e.location ? <span style={{ color: C.dim, fontSize: 26 }}> · {e.location}</span> : ''}
          </Row>)}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 12 }}>WORKOUT</div>
        <Row right={workout ? '✓ set' : 'not set'}>{workout ? (workout.name || workout.activity_type || 'Workout') : 'No workout planned'}</Row>
        <div style={{ fontSize: 28, color: C.dim, margin: '24px 0 12px' }}>ASK DYNO</div>
        {actions.map((x, k) => (
          <Row key={x.k} focused={k === focus} right={requested[x.k] ? <span style={{ color: C.good }}>sent ✓</span> : ''}>{x.label}</Row>
        ))}
      </div>
    </div>
  );
};

// ── Check-ins (1 = great … 5 = bad for pain; other: 1 = bad … 5 = great) ────
const BASE_CHECKINS = [
  { kind: 'shoulder', label: 'Shoulder', low: 'no pain', high: 'bad', goodLow: true },
  { kind: 'sleep_feel', label: 'Sleep', low: 'terrible', high: 'great', goodLow: false },
  { kind: 'energy', label: 'Energy', low: 'drained', high: 'great', goodLow: false },
  { kind: 'mood', label: 'Mood', low: 'rough', high: 'great', goodLow: false },
];
type CheckinDef = { kind: string; label: string; low: string; high: string; goodLow: boolean };
export const CheckInStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const today = etDate();
  const [vals, setVals] = useState<Record<string, number>>({});
  const [checkins, setCheckins] = useState<CheckinDef[]>([...BASE_CHECKINS]);
  const [focus, move] = useFocusList(checkins.length);

  useEffect(() => {
    (async () => {
      // Load existing scores for today
      const { data: existing } = await supabase.from('tv_checkins').select('kind,value').eq('user_id', userId).eq('date', today);
      const m: Record<string, number> = {};
      (existing || []).forEach((r: any) => { if (r.value?.score) m[r.kind] = r.value.score; });
      setVals(m);

      // If worked out recently, add a soreness check
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const { data: wo } = await supabase.from('workouts').select('id').eq('user_id', userId).gte('date', yesterday).limit(1);
      if (wo && wo.length > 0) {
        setCheckins([...BASE_CHECKINS, { kind: 'soreness', label: 'Soreness', low: 'none', high: 'very sore', goodLow: true }]);
      }
    })();
  }, [userId, today]);

  useRemote(async a => {
    if (a === 'select') {
      const c = checkins[focus];
      const next = ((vals[c.kind] || 0) % 5) + 1;
      setVals(v => ({ ...v, [c.kind]: next }));
      await supabase.from('tv_checkins').upsert({ user_id: userId, date: today, kind: c.kind, value: { score: next } }, { onConflict: 'user_id,date,kind' });
      onAnswered();
    } else move(a);
  });

  return (
    <div>
      {checkins.map((c, k) => {
        const v = vals[c.kind] || 0;
        const color = v === 0 ? C.dim : ((c.goodLow ? 6 - v : v) >= 4 ? C.good : (c.goodLow ? 6 - v : v) === 3 ? C.warn : C.bad);
        return (
          <Row key={c.kind} focused={k === focus}
            right={<span style={{ color }}>{v ? `${v}/5` : 'tap'} <span style={{ fontSize: 24 }}>{v ? '' : ''}</span></span>}>
            {c.label} <span style={{ color: C.dim, fontSize: 26 }}>({c.low} 1 → 5 {c.high})</span>
          </Row>
        );
      })}
      <div style={{ fontSize: 24, color: C.dim, marginTop: 8 }}>Select cycles the score · Dyno sees these</div>
    </div>
  );
};

// ── Questions: train/rest + uncategorized transactions ──────────────────────
interface Q { id: string; prompt: string; sub?: string; options: string[]; answer: (i: number) => Promise<void> }

export const QuestionsStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const [queue, setQueue] = useState<Q[] | null>(null);
  const [done, setDone] = useState(0);
  const today = etDate();

  useEffect(() => {
    (async () => {
      const qs: Q[] = [];
      const { data: rest } = await supabase.from('tv_checkins').select('id').eq('user_id', userId).eq('date', today).eq('kind', 'rest_day').limit(1);
      if (!rest || !rest.length) {
        qs.push({
          id: 'rest', prompt: 'Train or rest today?', options: ['Train', 'Rest day'],
          answer: async i => { await supabase.from('tv_checkins').upsert({ user_id: userId, date: today, kind: 'rest_day', value: { rest: i === 1 } }, { onConflict: 'user_id,date,kind' }); },
        });
      }
      const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
      const [unc, cats] = await Promise.all([
        supabase.from('financial_transactions').select('id,date,amount,description,merchant_name').eq('user_id', userId).is('custom_category', null).eq('is_duplicate', false).gte('date', since).order('date', { ascending: false }).limit(12),
        supabase.from('financial_transactions').select('custom_category').eq('user_id', userId).not('custom_category', 'is', null).gte('date', new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10)).limit(1500),
      ]);
      const freq: Record<string, number> = {};
      (cats.data || []).forEach((r: any) => {
        const c = r.custom_category; if (c && c.toLowerCase() !== 'uncategorized' && c.toLowerCase() !== 'transfer') freq[c] = (freq[c] || 0) + 1;
      });
      const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 6).map(e => e[0]);
      (unc.data || []).forEach((t: any) => {
        qs.push({
          id: 'tx' + t.id,
          prompt: `${t.merchant_name || t.description}`,
          sub: `${t.date} · $${Math.abs(Number(t.amount)).toFixed(2)}${Number(t.amount) > 0 ? ' (credit)' : ''}`,
          options: [...top, 'Skip'],
          answer: async i => {
            if (i >= top.length) return;
            await supabase.from('financial_transactions').update({ custom_category: top[i], tagged_by: 'tv' }).eq('id', t.id).eq('user_id', userId);
            await logTvEvent(userId, 'txn_categorized', { id: t.id, category: top[i] });
          },
        });
      });
      setQueue(qs);
    })();
  }, [userId, today]);

  const q = queue && queue[done];
  const [focus, move, resetFocus] = useFocusList(q ? q.options.length : 0);
  useEffect(() => { resetFocus(); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  useRemote(async a => {
    if (!q) return;
    if (a === 'select') {
      await q.answer(focus); onAnswered(); setDone(d => d + 1);
    } else move(a);
  });

  if (!queue) return <Empty>Loading questions…</Empty>;
  if (!q) return <Empty>All caught up ✅<div style={{ fontSize: 26, marginTop: 12 }}>{queue.length} answered</div></Empty>;
  return (
    <div key={q.id}>
      <div style={{ fontSize: 50, fontWeight: 700 }}>{q.prompt}</div>
      {q.sub && <div style={{ fontSize: 30, color: C.dim, marginBottom: 18 }}>{q.sub}</div>}
      <div style={{ marginTop: 14 }}>
        {q.options.map((o, k) => <Row key={o} focused={k === focus}>{o}</Row>)}
      </div>
      <div style={{ fontSize: 24, color: C.dim }}>Question {done + 1} of {queue.length}</div>
    </div>
  );
};

// ── Morning briefing overview ───────────────────────────────────────────────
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

export const BriefingStep: React.FC<StepProps & { location: TvLocation }> = ({ userId, location }) => {
  const today = etDate();
  const [wx, setWx] = useState<{ temp: number; code: number; hi: number; lo: number } | null>(null);
  const [counts, setCounts] = useState<{ tasks: number; overdue: number; events: number } | null>(null);
  const [checkins, setCheckins] = useState<Record<string, number>>({});
  const loc = location || DEFAULT_LOCATION;

  useEffect(() => {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`)
      .then(r => r.json())
      .then(j => setWx({ temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]) }))
      .catch(() => {});
  }, [loc.lat, loc.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    (async () => {
      const start = today + 'T00:00:00'; const end = today + 'T23:59:59';
      const [taskRes, evRes, ciRes] = await Promise.all([
        supabase.from('tasks').select('id,due_date').eq('user_id', userId).neq('status', 'completed').neq('status', 'cancelled'),
        supabase.from('calendar_events').select('id').eq('user_id', userId).gte('start_time', start).lte('start_time', end),
        supabase.from('tv_checkins').select('kind,value').eq('user_id', userId).eq('date', today),
      ]);
      const tl = taskRes.data || [];
      setCounts({ tasks: tl.length, overdue: tl.filter((t: any) => t.due_date && t.due_date < today).length, events: (evRes.data || []).length });
      const ci: Record<string, number> = {};
      (ciRes.data || []).forEach((r: any) => { if (r.value?.score) ci[r.kind] = r.value.score; });
      setCheckins(ci);
    })();
  }, [userId, today]);

  const ciColor = (kind: string, v: number) => {
    const goodLow = kind === 'shoulder';
    const eff = goodLow ? 6 - v : v;
    return eff >= 4 ? C.good : eff === 3 ? C.warn : C.bad;
  };
  const CI_LABELS: Record<string, string> = { shoulder: 'Shoulder', sleep_feel: 'Sleep', energy: 'Energy' };

  return (
    <div style={{ display: 'flex', gap: 40, height: '100%' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 16 }}>WEATHER</div>
        {wx ? (
          <>
            <div style={{ fontSize: 90, lineHeight: 1 }}>{BFWX_ICON(wx.code)} {wx.temp}°</div>
            <div style={{ fontSize: 32, color: C.dim, marginTop: 10 }}>High {wx.hi}° · Low {wx.lo}°</div>
            <div style={{ fontSize: 28, color: C.dim, marginTop: 6 }}>{loc.name}</div>
          </>
        ) : <div style={{ fontSize: 34, color: C.dim }}>Loading…</div>}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 16 }}>TASKS</div>
        {counts ? (
          <>
            <div style={{ fontSize: 80, fontWeight: 700, lineHeight: 1 }}>{counts.tasks}</div>
            <div style={{ fontSize: 32, color: C.dim, marginTop: 10 }}>
              open{counts.overdue > 0 ? <span style={{ color: C.bad }}> · {counts.overdue} overdue</span> : ''}
            </div>
            <div style={{ fontSize: 32, marginTop: 16 }}>{counts.events} event{counts.events !== 1 ? 's' : ''} today</div>
          </>
        ) : <div style={{ fontSize: 34, color: C.dim }}>Loading…</div>}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 28, color: C.dim, marginBottom: 16 }}>CHECK-INS</div>
        {Object.keys(checkins).length === 0
          ? <div style={{ fontSize: 34, color: C.dim }}>Not logged yet</div>
          : ['shoulder', 'sleep_feel', 'energy'].filter(k => checkins[k]).map(k => (
            <div key={k} style={{ fontSize: 36, marginBottom: 10 }}>
              {CI_LABELS[k]} <span style={{ color: ciColor(k, checkins[k]), fontWeight: 600 }}>{checkins[k]}/5</span>
            </div>
          ))}
      </div>
    </div>
  );
};

// ── Journal? ────────────────────────────────────────────────────────────────
export const JournalStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const [sent, setSent] = useState<null | boolean>(null);
  const [focus, move] = useFocusList(2);
  useRemote(async a => {
    if (a === 'select' && sent === null) {
      if (focus === 0) await logTvEvent(userId, 'journal_requested', { date: etDate() });
      setSent(focus === 0); onAnswered();
    } else move(a);
  });
  if (sent === true) return <Empty>Great — Dyno will message you to start 📝</Empty>;
  if (sent === false) return <Empty>No problem. Skipping journal today.</Empty>;
  return (
    <div style={{ margin: 'auto', width: '60%' }}>
      <div style={{ fontSize: 56, fontWeight: 700, textAlign: 'center', marginBottom: 28 }}>Want to journal?</div>
      <Row focused={focus === 0}>Yes — let’s journal</Row>
      <Row focused={focus === 1}>Not today</Row>
    </div>
  );
};
