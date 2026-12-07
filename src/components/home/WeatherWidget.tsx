import React, { useEffect, useState } from 'react';
import { Card, CardContent, Typography, Box, Stack, Chip } from '@mui/material';
import { WbSunny, Cloud, Thunderstorm, AcUnit, Grain, Air } from '@mui/icons-material';

interface WxCurrent {
  temp: number;
  feels: number;
  code: number;
  hi: number;
  lo: number;
  pop: number;
  locationName: string;
}

const WX_ICON = (code: number): string => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code >= 45 && code <= 48) return '🌫️';
  if (code >= 51 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '❄️';
  if (code >= 80 && code <= 82) return '🌦️';
  if (code >= 85 && code <= 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

const DEFAULT_LAT = 40.8537;
const DEFAULT_LON = -73.8567;
const DEFAULT_NAME = 'Morris Park, Bronx';

async function fetchWeather(): Promise<WxCurrent> {
  const url = `https://api.open-meteo.com/v1/forecast`
    + `?latitude=${DEFAULT_LAT}&longitude=${DEFAULT_LON}`
    + `&current=temperature_2m,apparent_temperature,weather_code`
    + `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max`
    + `&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json();
  return {
    temp: Math.round(j.current.temperature_2m),
    feels: Math.round(j.current.apparent_temperature),
    code: j.current.weather_code,
    hi: Math.round(j.daily.temperature_2m_max[0]),
    lo: Math.round(j.daily.temperature_2m_min[0]),
    pop: j.daily.precipitation_probability_max[0] ?? 0,
    locationName: DEFAULT_NAME,
  };
}

const WeatherWidget: React.FC = () => {
  const [wx, setWx] = useState<WxCurrent | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    fetchWeather().then(setWx).catch(() => setErr(true));
  }, []);

  if (err) {
    return (
      <Card sx={{ height: '100%' }}>
        <CardContent>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Weather</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Couldn't load weather
          </Typography>
        </CardContent>
      </Card>
    );
  }

  if (!wx) {
    return (
      <Card sx={{ height: '100%' }}>
        <CardContent>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Weather</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Loading…
          </Typography>
        </CardContent>
      </Card>
    );
  }

  const rainWarning = wx.pop >= 50;

  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5, display: 'block', mb: 1 }}>
          Weather
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Typography sx={{ fontSize: '2.5rem', lineHeight: 1 }}>{WX_ICON(wx.code)}</Typography>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
              <Typography variant="h4" fontWeight={700} sx={{ lineHeight: 1 }}>
                {wx.temp}°
              </Typography>
              <Typography variant="caption" color="text.secondary">F</Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              Feels {wx.feels}° · {wx.hi}° / {wx.lo}°
            </Typography>
          </Box>
        </Box>
        <Box sx={{ mt: 1, display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
          {rainWarning && (
            <Chip
              size="small"
              label={`${wx.pop}% rain`}
              sx={{ height: 18, fontSize: '0.65rem', bgcolor: 'rgba(33,150,243,0.15)', color: '#90CAF9' }}
            />
          )}
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center', fontSize: '0.65rem' }}>
            {wx.locationName}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
};

export default WeatherWidget;
