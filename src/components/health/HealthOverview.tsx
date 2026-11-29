import React, { useMemo } from 'react';
import { Box, Typography, Grid, Card, CardContent, Stack, LinearProgress } from '@mui/material';
import { format, subDays, parseISO } from 'date-fns';
import { useSupabase } from '../../hooks/useSupabase';
import { etNow } from '../../lib/et';

const SLEEP_TARGET = 8;
const CAL_TARGET = 2200;
const PROTEIN_TARGET = 170;
const DAYS = 7;

const fmtH = (h: number) => `${h.toFixed(1)}h`;
const pctColor = (pct: number, invert = false) => {
  const good = invert ? pct <= 1 : pct >= 1;
  return good ? '#4CAF50' : pct >= (invert ? 0 : 0.8) ? '#FF9800' : '#F44336';
};

const StatCard: React.FC<{
  label: string;
  value: string;
  sub?: string;
  bar?: { value: number; max: number; color: string };
  accent?: string;
}> = ({ label, value, sub, bar, accent = '#5B8DEF' }) => (
  <Card sx={{ height: '100%', '&:hover': { transform: 'none' } }}>
    <CardContent>
      <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.2, fontSize: '0.65rem' }}>
        {label}
      </Typography>
      <Typography variant="h5" fontWeight={700} sx={{ color: accent, mt: 0.25, mb: 0.25 }}>
        {value}
      </Typography>
      {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
      {bar && (
        <LinearProgress
          variant="determinate"
          value={Math.min((bar.value / bar.max) * 100, 100)}
          sx={{ mt: 1, height: 4, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.05)',
            '& .MuiLinearProgress-bar': { bgcolor: bar.color, borderRadius: 2 } }}
        />
      )}
    </CardContent>
  </Card>
);

interface SleepRow { date: string; hours: number | null; }
interface MealRow  { date: string; calories: number | null; protein_g: number | null; }
interface RecovRow { date: string; score: number | null; }
interface WorkoutRow { date: string; duration_minutes: number | null; workout_type: string | null; }

const HealthOverview: React.FC = () => {
  const today = etNow();
  const cutoff = format(subDays(today, DAYS - 1), 'yyyy-MM-dd');

  const { data: sleepData } = useSupabase<SleepRow>({
    table: 'sleep',
    order: { column: 'date', ascending: false },
    limit: DAYS + 2,
  });

  const { data: mealData } = useSupabase<MealRow>({
    table: 'meals',
    order: { column: 'date', ascending: false },
    limit: 60,
  });

  const { data: recovData } = useSupabase<RecovRow>({
    table: 'recovery_scores',
    order: { column: 'date', ascending: false },
    limit: DAYS + 2,
  });

  const { data: workoutData } = useSupabase<WorkoutRow>({
    table: 'workouts',
    order: { column: 'date', ascending: false },
    limit: 20,
  });

  // Sleep debt over last 7 nights
  const sleepStats = useMemo(() => {
    const nights = sleepData.filter(s => s.date >= cutoff && s.hours != null).slice(0, DAYS);
    if (!nights.length) return null;
    const avg = nights.reduce((s, n) => s + (n.hours ?? 0), 0) / nights.length;
    const debt = Math.max(0, (SLEEP_TARGET * nights.length) - nights.reduce((s, n) => s + (n.hours ?? 0), 0));
    return { avg, debt, nights: nights.length };
  }, [sleepData, cutoff]);

  // Nutrition 7-day moving average
  const nutritionStats = useMemo(() => {
    const days = new Map<string, { cal: number; protein: number }>();
    for (const m of mealData) {
      if (m.date < cutoff) continue;
      const cur = days.get(m.date) ?? { cal: 0, protein: 0 };
      cur.cal += m.calories ?? 0;
      cur.protein += m.protein_g ?? 0;
      days.set(m.date, cur);
    }
    const entries = [...days.values()];
    if (!entries.length) return null;
    const avgCal = entries.reduce((s, e) => s + e.cal, 0) / entries.length;
    const avgProtein = entries.reduce((s, e) => s + e.protein, 0) / entries.length;
    return { avgCal, avgProtein, days: entries.length };
  }, [mealData, cutoff]);

  // Recovery 7-day trend
  const recoveryStats = useMemo(() => {
    const scores = recovData.filter(r => r.date >= cutoff && r.score != null).slice(0, DAYS);
    if (!scores.length) return null;
    const avg = scores.reduce((s, r) => s + (r.score ?? 0), 0) / scores.length;
    const trend = scores.length >= 3
      ? scores.slice(0, 3).reduce((s, r) => s + (r.score ?? 0), 0) / 3
        - scores.slice(-3).reduce((s, r) => s + (r.score ?? 0), 0) / 3
      : 0;
    return { avg, trend, count: scores.length };
  }, [recovData, cutoff]);

  // Training load: sessions + minutes in last 7 days
  const trainingStats = useMemo(() => {
    const recent = workoutData.filter(w => w.date >= cutoff);
    const sessions = recent.length;
    const minutes = recent.reduce((s, w) => s + (w.duration_minutes ?? 0), 0);
    const sports = new Map<string, number>();
    for (const w of recent) {
      const t = w.workout_type ?? 'Other';
      sports.set(t, (sports.get(t) ?? 0) + 1);
    }
    return { sessions, minutes, sports: [...sports.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3) };
  }, [workoutData, cutoff]);

  const recovColor = recoveryStats
    ? recoveryStats.avg >= 67 ? '#4CAF50' : recoveryStats.avg >= 34 ? '#FF9800' : '#F44336'
    : '#5B8DEF';

  return (
    <Box>
      <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, display: 'block', mb: 2 }}>
        Last 7 days
      </Typography>

      <Grid container spacing={{ xs: 1.5, sm: 2 }} sx={{ mb: 3 }}>
        {/* Sleep debt */}
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          {sleepStats ? (
            <StatCard
              label="Sleep — 7-night avg"
              value={fmtH(sleepStats.avg)}
              sub={sleepStats.debt > 0
                ? `${fmtH(sleepStats.debt)} debt vs ${SLEEP_TARGET}h target`
                : `On target · ${sleepStats.nights} nights logged`
              }
              bar={{ value: sleepStats.avg, max: SLEEP_TARGET * 1.1, color: sleepStats.avg >= SLEEP_TARGET ? '#4CAF50' : '#FF9800' }}
              accent={sleepStats.avg >= SLEEP_TARGET ? '#4CAF50' : sleepStats.avg >= 7 ? '#FF9800' : '#F44336'}
            />
          ) : <Card><CardContent><Typography color="text.secondary" variant="body2">Sleep: no data</Typography></CardContent></Card>}
        </Grid>

        {/* Nutrition moving average */}
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          {nutritionStats ? (
            <Card sx={{ height: '100%', '&:hover': { transform: 'none' } }}>
              <CardContent>
                <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.2, fontSize: '0.65rem' }}>
                  Nutrition — 7-day avg
                </Typography>
                <Stack direction="row" spacing={2} sx={{ mt: 0.5, mb: 0.5 }}>
                  <Box>
                    <Typography variant="h5" fontWeight={700} sx={{ color: pctColor(nutritionStats.avgCal / CAL_TARGET, true) }}>
                      {Math.round(nutritionStats.avgCal)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">cal / {CAL_TARGET}</Typography>
                  </Box>
                  <Box>
                    <Typography variant="h5" fontWeight={700} sx={{ color: pctColor(nutritionStats.avgProtein / PROTEIN_TARGET) }}>
                      {Math.round(nutritionStats.avgProtein)}g
                    </Typography>
                    <Typography variant="caption" color="text.secondary">protein / {PROTEIN_TARGET}g</Typography>
                  </Box>
                </Stack>
                <Typography variant="caption" color="text.secondary">{nutritionStats.days} days with meals logged</Typography>
              </CardContent>
            </Card>
          ) : <Card><CardContent><Typography color="text.secondary" variant="body2">Nutrition: no data</Typography></CardContent></Card>}
        </Grid>

        {/* Recovery trend */}
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          {recoveryStats ? (
            <StatCard
              label="Recovery — 7-day avg"
              value={`${Math.round(recoveryStats.avg)}`}
              sub={recoveryStats.trend > 3
                ? `↑ Trending up (+${recoveryStats.trend.toFixed(0)} pts)`
                : recoveryStats.trend < -3
                  ? `↓ Trending down (${recoveryStats.trend.toFixed(0)} pts)`
                  : 'Holding steady'
              }
              bar={{ value: recoveryStats.avg, max: 100, color: recovColor }}
              accent={recovColor}
            />
          ) : <Card><CardContent><Typography color="text.secondary" variant="body2">Recovery: no data</Typography></CardContent></Card>}
        </Grid>

        {/* Training load */}
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card sx={{ height: '100%', '&:hover': { transform: 'none' } }}>
            <CardContent>
              <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.2, fontSize: '0.65rem' }}>
                Training — last 7 days
              </Typography>
              <Stack direction="row" spacing={2} sx={{ mt: 0.5 }}>
                <Box>
                  <Typography variant="h5" fontWeight={700} color="#764ba2">{trainingStats.sessions}</Typography>
                  <Typography variant="caption" color="text.secondary">sessions</Typography>
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight={700} color="#764ba2">{trainingStats.minutes}</Typography>
                  <Typography variant="caption" color="text.secondary">min</Typography>
                </Box>
              </Stack>
              {trainingStats.sports.length > 0 && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                  {trainingStats.sports.map(([t, n]) => `${t} ×${n}`).join(' · ')}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default HealthOverview;
