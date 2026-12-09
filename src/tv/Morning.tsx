import React, { useEffect, useRef, useState } from 'react';
import { Screen, Dots, Empty, C } from './ui';
import { TvLocation, etDate } from './useTvState';
import { supabase } from '../lib/supabase';
import WeatherStep from './Weather';
import { BriefingStep, TasksStep, DynoTasksStep, PlanStep, CheckInStep, QuestionsStep, JournalStep } from './Steps';

interface Props { userId: string; location: TvLocation; initialStep?: number; onFinish: () => void }

const STEPS = [
  { key: 'briefing', title: 'Morning' },
  { key: 'weather', title: 'Weather' },
  { key: 'tasks', title: 'Your Tasks' },
  { key: 'dyno', title: 'Dyno Tasks' },
  { key: 'plan', title: 'Plan' },
  { key: 'checkin', title: 'Check-in' },
  { key: 'questions', title: 'Questions' },
  { key: 'journal', title: 'Journal' },
  { key: 'done', title: 'All Set' },
] as const;

const SLIDE_MS: Record<string, number> = {
  briefing: 18_000,
  weather: 14_000,
  tasks: 12_000,
  dyno: 10_000,
  plan: 12_000,
  checkin: 10_000,
  questions: 14_000,
  journal: 8_000,
  done: 8_000,
};

const Morning: React.FC<Props> = ({ userId, location, initialStep, onFinish }) => {
  const [i, setI] = useState(Math.min(Math.max(0, initialStep || 0), STEPS.length - 1));
  const markedDone = useRef(false);

  // Auto-advance through slides — no remote, no keyboard, display-only.
  useEffect(() => {
    const key = STEPS[i].key;

    if (key === 'done') {
      // Mark flow complete once when the Done slide is reached
      if (!markedDone.current) {
        markedDone.current = true;
        (async () => {
          try {
            await supabase.from('morning_flow_sessions').upsert(
              { user_id: userId, date: etDate(), status: 'complete', completed_at: new Date().toISOString(), flow_data: {} },
              { onConflict: 'user_id,date' },
            );
          } catch (_) {}
        })();
      }
      const t = setTimeout(() => onFinish(), SLIDE_MS.done);
      return () => clearTimeout(t);
    }

    const dur = SLIDE_MS[key] || 12_000;
    const t = setTimeout(() => setI(prev => Math.min(prev + 1, STEPS.length - 1)), dur);
    return () => clearTimeout(t);
  }, [i, userId, onFinish]);

  const step = STEPS[i];
  return (
    <Screen title={step.title} step={`${i + 1} / ${STEPS.length}`}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {step.key === 'briefing' && <BriefingStep userId={userId} location={location} />}
        {step.key === 'weather' && <WeatherStep loc={location} />}
        {step.key === 'tasks' && <TasksStep userId={userId} />}
        {step.key === 'dyno' && <DynoTasksStep userId={userId} />}
        {step.key === 'plan' && <PlanStep userId={userId} />}
        {step.key === 'checkin' && <CheckInStep userId={userId} />}
        {step.key === 'questions' && <QuestionsStep userId={userId} />}
        {step.key === 'journal' && <JournalStep userId={userId} />}
        {step.key === 'done' && (
          <Empty>
            <div style={{ fontSize: 64, color: C.text, fontWeight: 700 }}>You're set for the day ☀️</div>
            <div style={{ marginTop: 16, fontSize: 28 }}>Heading back to home…</div>
          </Empty>
        )}
      </div>
      <Dots n={STEPS.length} i={i} />
    </Screen>
  );
};

export default Morning;
