import React, { useMemo } from 'react';
import {
  Card, CardContent, Typography, Box, Stack, Chip, Grid, Divider,
} from '@mui/material';
import {
  Favorite, CalendarToday, Assignment, Restaurant, Lightbulb, WbSunny,
} from '@mui/icons-material';
import { format, parseISO } from 'date-fns';
import { useRecovery } from '../../hooks/useRecovery';
import { useTasks } from '../../hooks/useTasks';
import { useNutrition } from '../../hooks/useNutrition';
import { useRecommendations } from '../../hooks/useRecommendations';
import { useSupabase } from '../../hooks/useSupabase';
import WeatherWidget from './WeatherWidget';
import { etNow } from '../../lib/et';

const BAND_COLOR: Record<string, string> = {
  green: '#4CAF50',
  yellow: '#FFB74D',
  red: '#E57373',
};

const categoryColor = (category: string | null): string => {
  switch (category) {
    case 'work':    return '#5B8DEF';
    case 'fitness': return '#FF9800';
    case 'social':  return '#4CAF50';
    case 'travel':  return '#764ba2';
    case 'health':  return '#E57373';
    default:        return '#7d8590';
  }
};

interface CalEvent {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  all_day: boolean;
  category: string | null;
}

const SectionLabel: React.FC<{ icon: React.ReactNode; label: string }> = ({ icon, label }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
    <Box sx={{ color: 'text.secondary', display: 'flex' }}>{icon}</Box>
    <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ letterSpacing: 1.1, fontSize: '0.65rem', textTransform: 'uppercase' }}>
      {label}
    </Typography>
  </Box>
);

const MorningBriefingPanel: React.FC = () => {
  const todayStr = format(etNow(), 'yyyy-MM-dd');
  const { latest: recovery } = useRecovery('7d');
  const { data: tasks } = useTasks();
  const { todayMacros, loading: nutritionLoading } = useNutrition('7d');
  const { latestByHorizon } = useRecommendations('daily', 10);

  const { data: calEvents } = useSupabase<CalEvent>({
    table: 'calendar_events',
    order: { column: 'start_time', ascending: true },
    filters: { start_time: { gte: todayStr, lte: todayStr + 'T23:59:59' } },
    limit: 20,
  });

  const topTasks = useMemo(() =>
    tasks
      .filter(t => t.status === 'pending' || t.status === 'blocked')
      .sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3))
      .slice(0, 3),
    [tasks]
  );

  const recs = latestByHorizon.daily.slice(0, 3);
  const bandColor = recovery?.band ? BAND_COLOR[recovery.band] : '#9E9E9E';
  const bandLabel = recovery?.band === 'green' ? 'Recovered' : recovery?.band === 'yellow' ? 'Moderate' : recovery?.band === 'red' ? 'Strained' : null;

  return (
    <Card sx={{ '&:hover': { transform: 'none' } }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, display: 'block', mb: 2 }}>
          Morning Briefing
        </Typography>

        <Grid container spacing={2.5}>
          {/* Recovery */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<Favorite sx={{ fontSize: 14 }} />} label="Recovery" />
            {recovery?.score != null ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="h4" fontWeight={700} sx={{ color: bandColor, lineHeight: 1 }}>
                  {recovery.score}
                </Typography>
                {bandLabel && (
                  <Chip
                    size="small"
                    label={bandLabel}
                    sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700, bgcolor: `${bandColor}22`, color: bandColor, border: `1px solid ${bandColor}44` }}
                  />
                )}
              </Box>
            ) : (
              <Typography variant="body2" color="text.secondary">No score yet</Typography>
            )}
            {recovery?.flags && recovery.flags.length > 0 && (
              <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {recovery.flags.slice(0, 2).map(f => (
                  <Chip
                    key={f}
                    size="small"
                    label={f.replace(/_/g, ' ')}
                    sx={{ height: 16, fontSize: '0.6rem', bgcolor: 'rgba(229,115,115,0.12)', color: '#E57373' }}
                  />
                ))}
              </Box>
            )}
          </Grid>

          {/* Today's calendar events */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<CalendarToday sx={{ fontSize: 14 }} />} label={`Today · ${calEvents.length} event${calEvents.length !== 1 ? 's' : ''}`} />
            {calEvents.length === 0 ? (
              <Typography variant="caption" color="text.secondary">Nothing scheduled today.</Typography>
            ) : (
              <Stack spacing={0.5}>
                {calEvents.slice(0, 4).map(e => {
                  const start = parseISO(e.start_time);
                  const c = categoryColor(e.category);
                  return (
                    <Box key={e.id} sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                      <Typography variant="caption" sx={{ color: 'text.secondary', minWidth: 48, fontVariantNumeric: 'tabular-nums', fontSize: '0.65rem' }}>
                        {e.all_day ? 'All day' : format(start, 'h:mma').replace(':00', '').toLowerCase()}
                      </Typography>
                      <Box sx={{ width: 2, height: 10, bgcolor: c, borderRadius: 1, flexShrink: 0, alignSelf: 'center' }} />
                      <Typography variant="caption" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                        {e.title}
                      </Typography>
                    </Box>
                  );
                })}
                {calEvents.length > 4 && (
                  <Typography variant="caption" color="text.secondary">+{calEvents.length - 4} more</Typography>
                )}
              </Stack>
            )}
          </Grid>

          {/* Top 3 tasks */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<Assignment sx={{ fontSize: 14 }} />} label={`Tasks · ${tasks.filter(t => t.status === 'pending' || t.status === 'blocked').length} open`} />
            {topTasks.length === 0 ? (
              <Typography variant="caption" color="text.secondary">All clear 🎉</Typography>
            ) : (
              <Stack spacing={0.4}>
                {topTasks.map(t => (
                  <Box key={t.id} sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
                    <Chip
                      label={`P${t.priority ?? 3}`}
                      size="small"
                      sx={{
                        height: 15, fontSize: '0.58rem', fontWeight: 700, flexShrink: 0,
                        bgcolor: t.priority === 1 ? 'rgba(239,83,80,0.15)' : t.priority === 2 ? 'rgba(255,183,77,0.15)' : 'rgba(100,181,246,0.15)',
                        color: t.priority === 1 ? '#EF5350' : t.priority === 2 ? '#FFB74D' : '#64B5F6',
                      }}
                    />
                    <Typography variant="caption" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {t.title}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </Grid>

          <Grid size={{ xs: 12 }}>
            <Divider sx={{ opacity: 0.08 }} />
          </Grid>

          {/* Nutrition */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<Restaurant sx={{ fontSize: 14 }} />} label="Today's Nutrition" />
            {nutritionLoading ? (
              <Typography variant="caption" color="text.secondary">Loading…</Typography>
            ) : (todayMacros?.total_calories ?? 0) === 0 ? (
              <Typography variant="caption" color="text.secondary">Nothing logged yet</Typography>
            ) : (
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
                  <Typography variant="h5" fontWeight={700} sx={{ color: '#5B8DEF', lineHeight: 1 }}>
                    {Math.round(todayMacros.total_calories)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">cal</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {Math.round(todayMacros.total_protein)}g protein · {Math.round(todayMacros.total_carbs)}g carbs · {Math.round(todayMacros.total_fat)}g fat
                </Typography>
              </Box>
            )}
          </Grid>

          {/* Recommendations */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<Lightbulb sx={{ fontSize: 14 }} />} label="Today's Focus" />
            {recs.length === 0 ? (
              <Typography variant="caption" color="text.secondary">No recommendations yet</Typography>
            ) : (
              <Stack spacing={0.4}>
                {recs.map((r, i) => (
                  <Box key={r.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75 }}>
                    <Typography variant="caption" sx={{ color: '#FFB74D', flexShrink: 0, fontWeight: 700 }}>{i + 1}.</Typography>
                    <Typography variant="caption" sx={{ flex: 1, lineHeight: 1.4 }}>{r.rec}</Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </Grid>

          {/* Weather */}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <SectionLabel icon={<WbSunny sx={{ fontSize: 14 }} />} label="Weather" />
            <WeatherInline />
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  );
};

const DEFAULT_LAT = 40.8537;
const DEFAULT_LON = -73.8567;
const DEFAULT_NAME = 'Morris Park, Bronx';

interface WxInline { temp: number; feels: number; code: number; hi: number; lo: number; pop: number }
const WX_ICON = (code: number): string => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code >= 45 && code <= 48) return '🌫️';
  if (code >= 51 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '❄️';
  if (code >= 80 && code <= 82) return '🌦️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

const WeatherInline: React.FC = () => {
  const [wx, setWx] = React.useState<WxInline | null>(null);
  const [err, setErr] = React.useState(false);

  React.useEffect(() => {
    const url = `https://api.open-meteo.com/v1/forecast`
      + `?latitude=${DEFAULT_LAT}&longitude=${DEFAULT_LON}`
      + `&current=temperature_2m,apparent_temperature,weather_code`
      + `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max`
      + `&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`;
    fetch(url)
      .then(r => r.json())
      .then(j => setWx({
        temp: Math.round(j.current.temperature_2m),
        feels: Math.round(j.current.apparent_temperature),
        code: j.current.weather_code,
        hi: Math.round(j.daily.temperature_2m_max[0]),
        lo: Math.round(j.daily.temperature_2m_min[0]),
        pop: j.daily.precipitation_probability_max[0] ?? 0,
      }))
      .catch(() => setErr(true));
  }, []);

  if (err) return <Typography variant="caption" color="text.secondary">Couldn't load</Typography>;
  if (!wx) return <Typography variant="caption" color="text.secondary">Loading…</Typography>;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography sx={{ fontSize: '1.5rem', lineHeight: 1 }}>{WX_ICON(wx.code)}</Typography>
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
          <Typography variant="h5" fontWeight={700} sx={{ lineHeight: 1 }}>{wx.temp}°F</Typography>
        </Box>
        <Typography variant="caption" color="text.secondary">
          Feels {wx.feels}° · H {wx.hi}° L {wx.lo}°
        </Typography>
        {wx.pop >= 40 && (
          <Typography variant="caption" sx={{ display: 'block', color: '#90CAF9' }}>
            {wx.pop}% chance of rain
          </Typography>
        )}
      </Box>
    </Box>
  );
};

export default MorningBriefingPanel;
