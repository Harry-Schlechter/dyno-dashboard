import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C, Row, Empty } from './ui';
import { useRemote } from './remote';
import { etDate, logTvEvent } from './useTvState';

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

// ── My tasks ────────────────────────────────────────────────────────────────
export const TasksStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [focus, move] = useFocusList(tasks?.length || 0);
  const today = etDate();

  const load = useCallback(async () => {
    const { data } = await supabase.from('tasks').select('id,title,status,priority,due_date')
      .eq('user_id', userId).neq('status', 'completed')
      .order('priority', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false });
    setTasks(data || []);
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  useRemote(async a => {
    if (!tasks) return;
    const t = tasks[focus];
    if (a === 'menu' && t) { setPendingDelete(t.id); return; }
    if (a === 'select' && t) {
      if (pendingDelete === t.id) {
        await supabase.from('tasks').delete().eq('id', t.id).eq('user_id', userId);
        await logTvEvent(userId, 'task_deleted', { id: t.id, title: t.title });
        setPendingDelete(null); onAnswered(); load(); return;
      }
      await supabase.from('tasks').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', t.id).eq('user_id', userId);
      await logTvEvent(userId, 'task_completed', { id: t.id, title: t.title });
      onAnswered(); load(); return;
    }
    setPendingDelete(null);
    move(a);
  });

  if (!tasks) return <Empty>Loading tasks…</Empty>;
  if (!tasks.length) return <Empty>No open tasks 🎉<div style={{ fontSize: 26, marginTop: 12 }}>To add one, tell Dyno: “add task …”</div></Empty>;
  return (
    <div>
      {tasks.slice(0, 8).map((t, k) => {
        const overdue = t.due_date && t.due_date < today;
        const dueToday = t.due_date === today;
        return (
          <Row key={t.id} focused={k === focus}
            right={pendingDelete === t.id ? <span style={{ color: C.bad }}>Select = delete</span> : overdue ? <span style={{ color: C.bad }}>overdue</span> : dueToday ? <span style={{ color: C.warn }}>today</span> : t.due_date || ''}>
            ○ {t.title}
          </Row>
        );
      })}
      <div style={{ fontSize: 24, color: C.dim, marginTop: 8 }}>Select = done · Menu = delete · To add one, tell Dyno “add task …”</div>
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

// ── Check-ins (1 = great … 5 = bad for pain; sleep/energy 1 = bad … 5 = great) ─
const CHECKINS = [
  { kind: 'shoulder', label: 'Shoulder', low: 'no pain', high: 'bad', goodLow: true },
  { kind: 'sleep_feel', label: 'Sleep', low: 'terrible', high: 'great', goodLow: false },
  { kind: 'energy', label: 'Energy', low: 'drained', high: 'great', goodLow: false },
];
export const CheckInStep: React.FC<StepProps> = ({ userId, onAnswered }) => {
  const today = etDate();
  const [vals, setVals] = useState<Record<string, number>>({});
  const [focus, move] = useFocusList(CHECKINS.length);

  useEffect(() => {
    supabase.from('tv_checkins').select('kind,value').eq('user_id', userId).eq('date', today).then(({ data }: any) => {
      const m: Record<string, number> = {};
      (data || []).forEach((r: any) => { if (r.value?.score) m[r.kind] = r.value.score; });
      setVals(m);
    });
  }, [userId, today]);

  useRemote(async a => {
    if (a === 'select') {
      const c = CHECKINS[focus];
      const next = ((vals[c.kind] || 0) % 5) + 1;
      setVals(v => ({ ...v, [c.kind]: next }));
      await supabase.from('tv_checkins').upsert({ user_id: userId, date: today, kind: c.kind, value: { score: next } }, { onConflict: 'user_id,date,kind' });
      onAnswered();
    } else move(a);
  });

  return (
    <div>
      {CHECKINS.map((c, k) => {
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
