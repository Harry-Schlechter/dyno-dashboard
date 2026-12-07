import React, { useRef, useState } from 'react';
import { Screen, Dots, Empty, C } from './ui';
import { useRemote } from './remote';
import { TvLocation, logTvEvent, etDate } from './useTvState';
import { supabase } from '../lib/supabase';
import WeatherStep from './Weather';
import { BriefingStep, TasksStep, DynoTasksStep, PlanStep, CheckInStep, QuestionsStep, JournalStep } from './Steps';

interface Props { userId: string; location: TvLocation; initialStep?: number; onFinish: () => void }

const STEPS = [
  { key: 'briefing', title: 'Morning', hint: '→ next' },
  { key: 'weather', title: 'Weather', hint: '→ next' },
  { key: 'tasks', title: 'Your tasks', hint: '↑↓ navigate · Select = actions · → next' },
  { key: 'dyno', title: 'Dyno’s tasks', hint: '← back · → next' },
  { key: 'plan', title: 'Plan your day', hint: '↑↓ choose · Select ask Dyno · → next' },
  { key: 'checkin', title: 'Check-in', hint: '↑↓ choose · Select sets score · → next' },
  { key: 'questions', title: 'Questions', hint: '↑↓ choose · Select answer · → when done' },
  { key: 'journal', title: 'Journal', hint: '↑↓ choose · Select · → finish' },
  { key: 'done', title: 'All set', hint: 'Select = finish' },
] as const;

const Morning: React.FC<Props> = ({ userId, location, initialStep, onFinish }) => {
  const [i, setI] = useState(Math.min(Math.max(0, initialStep || 0), STEPS.length - 1));
  const answered = useRef(0);
  const onAnswered = () => { answered.current += 1; };

  useRemote(async a => {
    if (a === 'right') {
      if (i < STEPS.length - 1) setI(i + 1);
    } else if (a === 'left' || a === 'back') {
      if (i > 0) setI(i - 1); else if (a === 'back') onFinish();
    } else if (a === 'select' && STEPS[i].key === 'done') {
      await logTvEvent(userId, 'morning_flow_completed', { answered: answered.current });

      // Write completion to morning_flow_sessions (table must exist: see /Users/dyno/openclaw/bin/sql/morning_flow_sessions.sql)
      try {
        await supabase.from('morning_flow_sessions').upsert(
          { user_id: userId, date: etDate(), status: 'complete', completed_at: new Date().toISOString(), flow_data: { answered: answered.current } },
          { onConflict: 'user_id,date' },
        );
      } catch (_) {}

      // Queue post-flow analysis agent task
      try {
        await (supabase as any).from('agent_task_queue').insert({
          user_id: userId,
          requesting_agent: 'tv',
          assignee_agent: 'general',
          intent: 'action',
          prompt: `Morning flow completed for ${etDate()}. Analyze today's check-in data (tv_checkins, tasks, calendar_events) and generate a structured daily briefing. Write to agent_briefings (kind=morning, for_date=${etDate()}) with sections: headline, weather, calendar, my_focus (task_ids + summary), dyno_focus (task_ids + summary), reminders, if_time. Also append a permanent summary to journal_entries (type=daily_summary, date=${etDate()}).`,
          status: 'pending',
        });
      } catch (_) {}

      onFinish();
    }
  });

  const step = STEPS[i];
  const props = { userId, onAnswered };
  return (
    <Screen title={step.title} step={`${i + 1} / ${STEPS.length}`} hint={step.hint}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {step.key === 'briefing' && <BriefingStep userId={userId} onAnswered={onAnswered} location={location} />}
        {step.key === 'weather' && <WeatherStep loc={location} />}
        {step.key === 'tasks' && <TasksStep {...props} />}
        {step.key === 'dyno' && <DynoTasksStep {...props} />}
        {step.key === 'plan' && <PlanStep {...props} />}
        {step.key === 'checkin' && <CheckInStep {...props} />}
        {step.key === 'questions' && <QuestionsStep {...props} />}
        {step.key === 'journal' && <JournalStep {...props} />}
        {step.key === 'done' && (
          <Empty>
            <div style={{ fontSize: 64, color: C.text, fontWeight: 700 }}>You’re set for the day ☀️</div>
            <div style={{ marginTop: 16 }}>{answered.current} thing{answered.current === 1 ? '' : 's'} handled this morning</div>
          </Empty>
        )}
      </div>
      <Dots n={STEPS.length} i={i} />
    </Screen>
  );
};

export default Morning;
