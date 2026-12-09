import React, { useEffect, useState } from 'react';
import { Screen, Dots, Empty, C } from './ui';
import { TvLocation } from './useTvState';
import { TodayStep, TasksStep, DynoTasksStep, PlanStep, OpenQuestionsStep } from './Steps';

// View-only. The slide is tv_state.params.step, moved by Dyno (`tv.py scene morning --step N`).
// No timers, no auto-advance, and the page never marks the flow complete: bin/morning-flow-wrapup.py does that.
interface Props { userId: string; location: TvLocation; step: number }

const STEPS = [
  { key: 'today', title: 'Today' },
  { key: 'tasks', title: 'Your Tasks' },
  { key: 'dyno', title: 'Dyno Tasks' },
  { key: 'plan', title: 'Plan' },
  { key: 'questions', title: 'Open Questions' },
  { key: 'done', title: 'All Set' },
] as const;

const Morning: React.FC<Props> = ({ userId, location, step }) => {
  const remote = Math.min(Math.max(0, Math.floor(step) || 0), STEPS.length - 1);
  const [local, setLocal] = useState<number | null>(null);
  useEffect(() => { setLocal(null); }, [remote]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const d = e.key === 'ArrowRight' ? 1 : -1;
      setLocal(prev => Math.min(Math.max((prev ?? remote) + d, 0), STEPS.length - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [remote]);
  const i = local ?? remote;
  const cur = STEPS[i];
  return (
    <Screen title={cur.title} step={`${i + 1} / ${STEPS.length}`}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {cur.key === 'today' && <TodayStep userId={userId} location={location} />}
        {cur.key === 'tasks' && <TasksStep userId={userId} />}
        {cur.key === 'dyno' && <DynoTasksStep userId={userId} />}
        {cur.key === 'plan' && <PlanStep userId={userId} />}
        {cur.key === 'questions' && <OpenQuestionsStep userId={userId} />}
        {cur.key === 'done' && (
          <Empty>
            <div style={{ fontSize: 64, color: C.text, fontWeight: 700 }}>You're set for the day ☀️</div>
          </Empty>
        )}
      </div>
      <Dots n={STEPS.length} i={i} />
    </Screen>
  );
};

export default Morning;
