import React, { useMemo } from 'react';
import { Card, CardContent, Typography, Box, Stack, Chip, Divider } from '@mui/material';
import {
  Favorite, AccountBalance, Assignment, Event, Lightbulb, FitnessCenter,
} from '@mui/icons-material';
import { format, parseISO, isToday } from 'date-fns';
import { useRecovery } from '../../hooks/useRecovery';
import { useVitals } from '../../hooks/useVitals';
import { useTasks } from '../../hooks/useTasks';
import { useRecommendations } from '../../hooks/useRecommendations';
import { useSupabase } from '../../hooks/useSupabase';
import { etNow } from '../../lib/et';

interface CheckInItem {
  key: string;
  icon: React.ReactNode;
  label: string;
  value: string;
  status: 'green' | 'yellow' | 'red' | 'neutral';
  prompt: string | null;
}

const STATUS_COLOR = { green: '#4CAF50', yellow: '#FFB74D', red: '#E57373', neutral: '#7d8590' };

const DynamicCheckIn: React.FC = () => {
  const { latest: recovery } = useRecovery('7d');
  const { latest: vitals } = useVitals('7d');
  const { data: tasks } = useTasks();
  const { latestByHorizon } = useRecommendations('daily', 10);
  const todayStr = format(etNow(), 'yyyy-MM-dd');

  // Uncategorized transactions — fetch recent and filter client-side (useSupabase skips null filters)
  const { data: allRecentTxns } = useSupabase<{ id: string; custom_category: string | null; is_duplicate: boolean; amount: number; date: string }>({
    table: 'financial_transactions',
    order: { column: 'date', ascending: false },
    limit: 300,
  });

  // Today's calendar events
  const { data: calEvents } = useSupabase<{ id: string; title: string; start_time: string; end_time: string; all_day: boolean }>({
    table: 'calendar_events',
    filters: { start_time: { gte: todayStr, lte: todayStr + 'T23:59:59' } },
    limit: 50,
  });

  // Daily vitals for weight
  const { data: dailyLogs } = useSupabase<{ date: string; weight_lbs: number | null }>({
    table: 'daily_logs',
    order: { column: 'date', ascending: false },
    limit: 7,
  });

  const items = useMemo<CheckInItem[]>(() => {
    const out: CheckInItem[] = [];
    const today = etNow();
    const uncatTxns = allRecentTxns.filter(t => !t.custom_category && !t.is_duplicate);

    // 1. Recovery score
    if (recovery) {
      const score = recovery.score ?? null;
      const band = recovery.band;
      let status: CheckInItem['status'] = 'neutral';
      let prompt: string | null = null;
      if (band === 'green') {
        status = 'green';
        prompt = `You're recovered — green light for a hard session today.`;
      } else if (band === 'yellow') {
        status = 'yellow';
        prompt = `Moderate recovery — moderate effort is fine, hold off on max intensity.`;
      } else if (band === 'red') {
        status = 'red';
        prompt = `Low recovery — prioritize rest or light activity only today.`;
      }
      out.push({
        key: 'recovery',
        icon: <Favorite sx={{ fontSize: 16 }} />,
        label: 'Recovery',
        value: score != null ? `${score}/100 (${band ?? '—'})` : 'No score yet',
        status,
        prompt,
      });
    }

    // 2. HRV & resting HR from vitals
    if (vitals) {
      const hrv = vitals.hrv_rmssd;
      const rhr = vitals.resting_hr;
      if (hrv != null || rhr != null) {
        const parts: string[] = [];
        if (hrv != null) parts.push(`HRV ${Math.round(hrv)}ms`);
        if (rhr != null) parts.push(`RHR ${Math.round(rhr)}bpm`);

        let status: CheckInItem['status'] = 'neutral';
        let prompt: string | null = null;
        const hrvBase = vitals.hrv_rmssd_7d_avg;
        const rhrBase = vitals.resting_hr_7d_avg;
        if (hrv != null && hrvBase != null) {
          if (hrv >= hrvBase * 1.05) { status = 'green'; prompt = 'HRV above baseline — nervous system is well-recovered.'; }
          else if (hrv < hrvBase * 0.9) { status = 'red'; prompt = 'HRV notably below baseline — your body is under strain.'; }
        }
        if (rhr != null && rhrBase != null && rhr > rhrBase + 5) {
          status = 'yellow';
          prompt = `Resting HR elevated ${Math.round(rhr - rhrBase)} bpm above baseline.`;
        }

        out.push({
          key: 'vitals',
          icon: <FitnessCenter sx={{ fontSize: 16 }} />,
          label: 'Vitals',
          value: parts.join(' · ') || '—',
          status,
          prompt,
        });
      }
    }

    // 3. Weight (most recent log)
    const recentWeight = dailyLogs?.find(r => r.weight_lbs != null)?.weight_lbs ?? null;
    if (recentWeight != null) {
      out.push({
        key: 'weight',
        icon: <FitnessCenter sx={{ fontSize: 16 }} />,
        label: 'Weight',
        value: `${recentWeight} lbs`,
        status: 'neutral',
        prompt: null,
      });
    }

    // 4. Overdue tasks
    const overdueTasks = tasks.filter(t => {
      if (t.status !== 'pending' || !t.due_date) return false;
      return parseISO(t.due_date + 'T00:00:00') < today;
    });
    if (overdueTasks.length > 0) {
      out.push({
        key: 'overdue_tasks',
        icon: <Assignment sx={{ fontSize: 16 }} />,
        label: 'Overdue Tasks',
        value: `${overdueTasks.length} task${overdueTasks.length > 1 ? 's' : ''} overdue`,
        status: overdueTasks.length >= 3 ? 'red' : 'yellow',
        prompt: overdueTasks.slice(0, 2).map(t => t.title).join(' · ') + (overdueTasks.length > 2 ? ` +${overdueTasks.length - 2} more` : ''),
      });
    }

    // 5. Uncategorized transactions
    if (uncatTxns && uncatTxns.length > 0) {
      out.push({
        key: 'uncat_txns',
        icon: <AccountBalance sx={{ fontSize: 16 }} />,
        label: 'Uncategorized Spend',
        value: `${uncatTxns.length} transaction${uncatTxns.length > 1 ? 's' : ''} need categorization`,
        status: uncatTxns.length >= 10 ? 'yellow' : 'neutral',
        prompt: uncatTxns.length >= 5 ? 'Head to Finances → Spending to tag these.' : null,
      });
    }

    // 6. Today's calendar events
    const todayEventCount = calEvents?.length ?? 0;
    if (todayEventCount > 0) {
      out.push({
        key: 'calendar',
        icon: <Event sx={{ fontSize: 16 }} />,
        label: "Today's Schedule",
        value: `${todayEventCount} event${todayEventCount > 1 ? 's' : ''} today`,
        status: 'neutral',
        prompt: calEvents?.slice(0, 2).map(e => e.title).join(' · ') || null,
      });
    }

    // 7. Active recommendations
    const recs = latestByHorizon.daily;
    if (recs.length > 0) {
      out.push({
        key: 'recommendations',
        icon: <Lightbulb sx={{ fontSize: 16 }} />,
        label: "Today's Focus",
        value: recs[0].rec,
        status: 'neutral',
        prompt: recs.length > 1 ? `+${recs.length - 1} more recommendation${recs.length > 2 ? 's' : ''}` : null,
      });
    }

    return out;
  }, [recovery, vitals, tasks, latestByHorizon, allRecentTxns, calEvents, dailyLogs]);

  if (items.length === 0) return null;

  return (
    <Card sx={{ '&:hover': { transform: 'none' } }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, display: 'block', mb: 1.5 }}>
          Daily Check-In
        </Typography>
        <Stack spacing={0}>
          {items.map((item, i) => {
            const color = STATUS_COLOR[item.status];
            return (
              <React.Fragment key={item.key}>
                {i > 0 && <Divider sx={{ opacity: 0.1, my: 0.75 }} />}
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
                  <Box sx={{ color, mt: 0.1, flexShrink: 0 }}>
                    {item.icon}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ letterSpacing: 0.5, textTransform: 'uppercase', fontSize: '0.65rem' }}>
                        {item.label}
                      </Typography>
                      {item.status !== 'neutral' && (
                        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
                      )}
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 500, mt: 0.1 }}>
                      {item.value}
                    </Typography>
                    {item.prompt && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                        {item.prompt}
                      </Typography>
                    )}
                  </Box>
                </Box>
              </React.Fragment>
            );
          })}
        </Stack>
      </CardContent>
    </Card>
  );
};

export default DynamicCheckIn;
