import React, { useEffect, useState } from 'react';
import { C } from './ui';
import { TvLocation } from './useTvState';

interface Wx {
  nowTemp: number; nowFeels: number; nowCode: number; hi: number; lo: number;
  hours: { label: string; temp: number; pop: number }[];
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
    + '&hourly=temperature_2m,precipitation_probability'
    + '&daily=temperature_2m_max,temperature_2m_min'
    + '&temperature_unit=fahrenheit&timezone=auto&forecast_days=2';
  const r = await fetch(url);
  if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json();
  const nowIso: string = j.current.time;
  const start = Math.max(0, j.hourly.time.findIndex((t: string) => t >= nowIso.slice(0, 13) + ':00'));
  const hours = j.hourly.time.slice(start, start + 12).map((t: string, k: number) => {
    const h = new Date(t).getHours();
    return {
      label: h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p',
      temp: Math.round(j.hourly.temperature_2m[start + k]),
      pop: j.hourly.precipitation_probability[start + k] ?? 0,
    };
  });
  return {
    nowTemp: Math.round(j.current.temperature_2m),
    nowFeels: Math.round(j.current.apparent_temperature),
    nowCode: j.current.weather_code,
    hi: Math.round(j.daily.temperature_2m_max[0]),
    lo: Math.round(j.daily.temperature_2m_min[0]),
    hours,
  };
}

const WeatherCard: React.FC<{ loc: TvLocation }> = ({ loc }) => {
  const [wx, setWx] = useState<Wx | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    const run = () => fetchWx(loc).then(w => { setWx(w); setErr(false); }).catch(() => setErr(true));
    run();
    const t = setInterval(run, 10 * 60_000);
    return () => clearInterval(t);
  }, [loc.lat, loc.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!wx) return <div style={{ fontSize: 28, color: C.dim }}>{err ? 'Couldn’t load the weather' : 'Loading weather…'}</div>;

  const rainy = wx.hours.filter(h => h.pop >= 50).map(h => h.label);
  const headline = rainy.length
    ? `Rain likely ${rainy[0]}${rainy.length > 1 ? `–${rainy[rainy.length - 1]}` : ''}`
    : wx.hi < 40 ? 'Bundle up' : wx.hi > 85 ? 'Hot one — stay hydrated' : 'Dry day ahead';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ fontSize: 76 }}>{ICON(wx.nowCode)}</div>
        <div>
          <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1 }}>{wx.nowTemp}°</div>
          <div style={{ fontSize: 26, color: C.feels }}>Feels like {wx.nowFeels}°</div>
        </div>
        <div style={{ marginLeft: 8 }}>
          <div style={{ fontSize: 30 }}>{headline}</div>
          <div style={{ fontSize: 24, color: C.dim }}>H {wx.hi}° · L {wx.lo}°</div>
          <div style={{ fontSize: 22, color: C.dim }}>{loc.name}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 14 }}>
        {wx.hours.map((h, k) => (
          <div key={k} style={{ flex: 1, textAlign: 'center', background: C.panel2, borderRadius: 10, padding: '6px 0' }}>
            <div style={{ fontSize: 20, color: C.dim }}>{h.label}</div>
            <div style={{ fontSize: 26, fontWeight: 600 }}>{h.temp}°</div>
            <div style={{ fontSize: 20, color: h.pop >= 40 ? C.rain : C.dim }}>{h.pop}%</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default WeatherCard;
