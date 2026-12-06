import React from 'react';
import { Card, CardContent, Typography, Box, Chip, Tooltip, LinearProgress } from '@mui/material';
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts';
import { isToday, differenceInCalendarDays, parseISO, format } from 'date-fns';
import { useRecovery } from '../../hooks/useRecovery';
import { useSupabase } from '../../hooks/useSupabase';

import { etNow } from '../../lib/et';
// Whoop-style recovery ring: a single 0-100 score with band color, the top
// drivers that moved it, and a confidence badge so a thin-data day reads honestly.

const Ring: React.FC<{ score: number; color: string }> = ({ score, color }) => {
  const size = 132;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - score / 100);
  return (
    <Box sx={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <Typography variant="h3" fontWeight={800} sx={{ color, lineHeight: 1 }}>{score}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: 1 }}>RECOVERY</Typography>
      </Box>
    </Box>
  );
};

const COMPONENT_WEIGHTS = { overnight: 0.48, cumulative: 0.30, load: 0.22 };
const componentColor = (score: number) =>
  score >= 67 ? '#4CAF50' : score >= 34 ? '#FFB74D' : '#E57373';
const ptsCost = (score: number, weight: number) => Math.round(weight * (100 - score));

const RecoveryRing: React.FC = () => {
  const { latest, trend, color, loading } = useRecovery('30d');
  const todayStr = format(etNow(), 'yyyy-MM-dd');
  const { data: vitalRows } = useSupabase<{ date: string; steps: number | null; distance_km: number | null; calories_active: number | null; hrv_rmssd: number | null }>({ table: 'daily_vitals', filters: { date: todayStr }, limit: 1 });
  const { data: logRows } = useSupabase<{ date: string; weight_lbs: number | null }>({ table: 'daily_logs', order: { column: 'date', ascending: false }, limit: 7 });
  const vitals = vitalRows[0] ?? null;
  const recentWeight = logRows.find(r => r.weight_lbs != null)?.weight_lbs ?? null;

  if (loading) return null;
  if (!latest || latest.score == null) {
    return (
      <Card>
        <CardContent>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Recovery</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            No score yet — wear the watch to bed (HRV + sleep) and it'll compute overnight.
          </Typography>
        </CardContent>
      </Card>
    );
  }

  const bandLabel = latest.band === 'green' ? 'Recovered' : latest.band === 'yellow' ? 'Moderate' : 'Strained';
  const daysOld = differenceInCalendarDays(etNow(), parseISO(latest.date));
  const stale = !isToday(parseISO(latest.date));

  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Recovery</Typography>
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            {stale && (
              <Tooltip title="No new score has computed since this date — today's overnight data may not have synced in time for the recovery job.">
                <Chip
                  size="small" label={daysOld === 1 ? 'from yesterday' : `${daysOld}d old`}
                  sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'rgba(255,152,0,0.15)', color: '#FF9800' }}
                />
              </Tooltip>
            )}
            {latest.confidence !== 'high' && (
              <Tooltip title="Score confidence is limited by missing overnight data. Wear the watch nightly to sharpen it.">
                <Chip size="small" label={`${latest.confidence} confidence`} sx={{ height: 18, fontSize: '0.6rem' }} />
              </Tooltip>
            )}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Ring score={latest.score} color={color} />

          <Box sx={{ flex: 1, minWidth: 180 }}>
            <Chip
              size="small" label={bandLabel}
              sx={{ mb: 1, fontWeight: 700, bgcolor: `${color}22`, color }}
            />
            {[
              { key: 'overnight', label: 'Overnight', sub: 'HRV · sleep quality · RHR', score: latest.component_overnight, weight: COMPONENT_WEIGHTS.overnight },
              { key: 'cumulative', label: 'Cumulative', sub: 'sleep debt · HRV/RHR trends', score: latest.component_cumulative, weight: COMPONENT_WEIGHTS.cumulative },
              { key: 'load', label: 'Load', sub: 'training load · consistency', score: latest.component_load, weight: COMPONENT_WEIGHTS.load },
            ].map(({ key, label, sub, score, weight }) => {
              const pts = score != null ? ptsCost(score, weight) : null;
              const ptsColor = pts != null && pts > 10 ? '#E57373' : pts != null && pts > 5 ? '#FF9800' : 'text.secondary';
              return (
                <Box key={key} sx={{ mb: 0.75 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Typography variant="caption" fontWeight={600} sx={{ minWidth: 72 }}>{label}</Typography>
                    <Typography variant="caption" sx={{ minWidth: 20, textAlign: 'right' }}>
                      {score != null ? score : '—'}
                    </Typography>
                    {score != null ? (
                      <LinearProgress
                        variant="determinate"
                        value={score}
                        sx={{
                          flex: 1, height: 4, borderRadius: 2,
                          bgcolor: 'rgba(255,255,255,0.08)',
                          '& .MuiLinearProgress-bar': { bgcolor: componentColor(score), borderRadius: 2 },
                        }}
                      />
                    ) : (
                      <Box sx={{ flex: 1 }} />
                    )}
                    {pts != null && (
                      <Typography variant="caption" sx={{ minWidth: 44, textAlign: 'right', color: ptsColor, fontSize: '0.65rem' }}>
                        −{pts} {pts === 1 ? 'pt' : 'pts'}
                      </Typography>
                    )}
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6rem' }}>{sub}</Typography>
                </Box>
              );
            })}
            {latest.sleep_debt_7d != null && (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: latest.sleep_debt_7d > 7 ? '#FF9800' : latest.sleep_debt_7d > 3 ? '#FFB74D' : 'text.secondary', fontSize: '0.65rem' }}>
                🛌 {latest.sleep_debt_7d.toFixed(1)}h sleep debt this week (avg {((56 - latest.sleep_debt_7d) / 7).toFixed(1)}h → need 8h)
              </Typography>
            )}
          </Box>

          {trend.length > 3 && (
            <Box sx={{ width: 90, height: 60 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend}>
                  <YAxis hide domain={[0, 100]} />
                  <Line type="monotone" dataKey="score" stroke={color} strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </Box>
          )}
        </Box>

        {latest.flags && latest.flags.length > 0 && (
          <Box sx={{ mt: 1.5, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
            {latest.flags.map((f) => (
              <Chip key={f} size="small" label={f.replace(/_/g, ' ')} sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'rgba(229,115,115,0.15)', color: '#E57373' }} />
            ))}
          </Box>
        )}
        <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid rgba(255,255,255,0.06)', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
          {[
            { label: 'HRV', value: latest.hrv_rmssd != null ? `${Math.round(latest.hrv_rmssd)}ms` : vitals?.hrv_rmssd != null ? `${Math.round(vitals.hrv_rmssd)}ms` : '—' },
            { label: 'Steps', value: vitals?.steps != null ? vitals.steps.toLocaleString() : '—' },
            { label: 'Distance', value: vitals?.distance_km != null ? `${vitals.distance_km.toFixed(1)}km` : '—' },
            { label: 'Cal burned', value: vitals?.calories_active != null ? vitals.calories_active.toLocaleString() : '—' },
            { label: 'Weight', value: recentWeight != null ? `${recentWeight}lb` : '—' },
          ].map(({ label, value }) => (
            <Box key={label}>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6rem', letterSpacing: 0.5, textTransform: 'uppercase', display: 'block' }}>{label}</Typography>
              <Typography variant="caption" fontWeight={600}>{value}</Typography>
            </Box>
          ))}
        </Box>
      </CardContent>
    </Card>
  );
};

export default RecoveryRing;
