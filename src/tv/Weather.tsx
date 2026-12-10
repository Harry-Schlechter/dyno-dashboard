import React, { useEffect, useState } from 'react';
import { ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Legend } from 'recharts';
import { C, Empty } from './ui';
import { TvLocation } from './useTvState';

interface Wx {
  nowTemp: number; nowFeels: number; nowCode: number;
  hours: { label: string; temp: number; feels: number; pop: number; precip: number }[];
  days: { label: string; code: number; hi: number; lo: number; pop: number; precip: number }[];
}

const ICON = (code: number) => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code >= 45 && code <= 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '❄️';
  if (code >= 80 && code <= 82) return '🌧️';
  if (code >= 85 && code <= 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

async function fetchWx(loc: TvLocation): Promise<Wx> {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${loc.lat}&longitude=${loc.lon}`
    + '&current=temperature_2m,apparent_temperature,weather_code'
    + '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum'
    + '&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto&forecast_days=7';
  const r = await fetch(url);
  if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json();
  const nowIso: string = j.current.time; // local time at the location
  const start = Math.max(0, j.hourly.time.findIndex((t: string) => t >= nowIso.slice(0, 13) + ':00'));
  const hours = j.hourly.time.slice(start, start + 24).map((t: string, k: number) => {
    const i = start + k;
    const h = new Date(t).getHours();
    return {
      label: h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p',
      temp: Math.round(j.hourly.temperature_2m[i]),
      feels: Math.round(j.hourly.apparent_temperature[i]),
      pop: j.hourly.precipitation_probability[i] ?? 0,
      precip: j.hourly.precipitation[i] ?? 0,
    };
  });
  const days = j.daily.time.map((t: string, i: number) => ({
    label: i === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' }),
    code: j.daily.weather_code[i],
    hi: Math.round(j.daily.temperature_2m_max[i]),
    lo: Math.round(j.daily.temperature_2m_min[i]),
    pop: j.daily.precipitation_probability_max[i] ?? 0,
    precip: j.daily.precipitation_sum[i] ?? 0,
  }));
  return { nowTemp: Math.round(j.current.temperature_2m), nowFeels: Math.round(j.current.apparent_temperature), nowCode: j.current.weather_code, hours, days };
}

const WeatherStep: React.FC<{ loc: TvLocation }> = ({ loc }) => {
  const [wx, setWx] = useState<Wx | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { fetchWx(loc).then(setWx).catch(() => setErr(true)); }, [loc.lat, loc.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <Empty>Couldn’t load the weather</Empty>;
  if (!wx) return <Empty>Loading weather…</Empty>;

  const today = wx.days[0];
  // Fixed chrome ≈ 280 (title/hint/dots/padding) + header 130 + day strip 170 + gaps 40.
  const chartH = 440; // stage is a fixed 1920x1080 canvas
  const rainyHours = wx.hours.slice(0, 12).filter(h => h.pop >= 50).map(h => h.label);
  const headline = rainyHours.length
    ? `Rain likely around ${rainyHours[0]}${rainyHours.length > 1 ? `–${rainyHours[rainyHours.length - 1]}` : ''} — bring an umbrella`
    : today.hi < 40 ? 'Bundle up' : today.hi > 85 ? 'Hot one — stay hydrated' : 'Dry day ahead';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
        <div style={{ fontSize: 80 }}>{ICON(wx.nowCode)}</div>
        <div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1 }}>{wx.nowTemp}°</div>
          <div style={{ fontSize: 30, color: C.feels }}>Feels like {wx.nowFeels}°</div>
        </div>
        <div style={{ marginLeft: 24 }}>
          <div style={{ fontSize: 36 }}>{headline}</div>
          <div style={{ fontSize: 28, color: C.dim }}>High {today.hi}° · Low {today.lo}° · {loc.name}</div>
        </div>
      </div>

      <div style={{ height: chartH, background: C.panel, borderRadius: 18, padding: '12px 12px 0 0' }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={wx.hours} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#243049" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: C.dim, fontSize: 22 }} interval={1} axisLine={false} tickLine={false} />
            <YAxis yAxisId="t" tick={{ fill: C.dim, fontSize: 22 }} axisLine={false} tickLine={false} width={64} unit="°" domain={['dataMin - 3', 'dataMax + 3']} />
            <YAxis yAxisId="p" orientation="right" tick={{ fill: C.rain, fontSize: 22 }} axisLine={false} tickLine={false} width={72} unit="%" domain={[0, 100]} />
            <Legend wrapperStyle={{ fontSize: 24 }} />
            <Bar yAxisId="p" dataKey="pop" name="Rain chance" fill={C.rain} fillOpacity={0.45} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Line yAxisId="t" type="monotone" dataKey="temp" name="Temp" stroke={C.temp} strokeWidth={5} dot={false} isAnimationActive={false} />
            <Line yAxisId="t" type="monotone" dataKey="feels" name="Feels like" stroke={C.feels} strokeWidth={4} strokeDasharray="10 6" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        {wx.days.map(d => (
          <div key={d.label} style={{ flex: 1, background: C.panel, borderRadius: 14, padding: "8px 6px", textAlign: 'center' }}>
            <div style={{ fontSize: 24, color: C.dim }}>{d.label}</div>
            <div style={{ fontSize: 40 }}>{ICON(d.code)}</div>
            <div style={{ fontSize: 28, fontWeight: 600 }}>{d.hi}° <span style={{ color: C.dim, fontWeight: 400 }}>{d.lo}°</span></div>
            <div style={{ fontSize: 22, color: d.pop >= 40 ? C.rain : C.dim }}>{d.pop}%{d.precip >= 0.05 ? ` · ${d.precip.toFixed(2)}"` : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default WeatherStep;
