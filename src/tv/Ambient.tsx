import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { C } from './ui';
import { useRemote } from './remote';
import { TvLocation, DEFAULT_LOCATION, etDate } from './useTvState';

// Ambient screensaver with a private photo montage behind the clock and useful context.

const WX_ICON = (code: number) => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code >= 45 && code <= 48) return '🌫️';
  if (code >= 51 && code <= 67) return '🌦️';
  if (code >= 71 && code <= 77) return '❄️';
  if (code >= 80 && code <= 82) return '🌧️';
  if (code >= 85 && code <= 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

type Photo = { path: string; width: number; height: number; url: string };
const Ambient: React.FC<{ userId: string; onStart: () => void; showHint?: boolean; location?: TvLocation; hideCalendar?: boolean }> = ({ userId, onStart, showHint = true, location, hideCalendar = false }) => {
  const [now, setNow] = useState(new Date());
  const [next, setNext] = useState<{ title: string; when: string } | null>(null);
  const [wx, setWx] = useState<{ temp: number; code: number } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [frontLayer, setFrontLayer] = useState(0);
  const [photoMode, setPhotoMode] = useState(false);
  const transitioning = useRef(false);
  useRemote(a => { if (a === 'select') onStart(); });

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (hideCalendar) return;
    const load = async () => {
      const { data } = await supabase.from('calendar_events').select('title,start_time,all_day')
        .eq('user_id', userId).eq('all_day', false).gte('start_time', new Date().toISOString())
        .order('start_time').limit(1);
      const e = data && data[0];
      setNext(e ? { title: e.title, when: new Date(e.start_time).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) } : null);
    };
    load(); const t = setInterval(load, 10 * 60 * 1000); return () => clearInterval(t);
  }, [userId, hideCalendar]);
  useEffect(() => {
    const loc = location || DEFAULT_LOCATION;
    const load = () => fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code&temperature_unit=fahrenheit&timezone=auto`
    ).then(r => r.json()).then(j => setWx({ temp: Math.round(j.current.temperature_2m), code: j.current.weather_code })).catch(() => {});
    load(); const t = setInterval(load, 20 * 60 * 1000); return () => clearInterval(t);
  }, [location?.lat, location?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const { data, error } = await supabase.from('tv_photos').select('path,width,height').eq('user_id', userId).eq('active', true);
        const rows = data as { path: string; width: number; height: number }[] | null;
        if (error || !rows?.length) { if (alive) { setPhotos([]); setPhotoMode(false); } return; }
        const { data: signed, error: signError } = await supabase.storage.from('tv-photos').createSignedUrls(rows.map(p => p.path), 6 * 60 * 60);
        if (signError || !signed) { if (alive) { setPhotos([]); setPhotoMode(false); } return; }
        const shuffled: Photo[] = rows.map((p, i) => ({ ...p, url: signed[i]?.signedUrl || '' })).filter((p: Photo) => p.url);
        for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
        if (alive) { setPhotos(shuffled); setPhotoIndex(0); setFrontLayer(0); setPhotoMode(shuffled.length > 0); }
      } catch { if (alive) { setPhotos([]); setPhotoMode(false); } }
    };
    load(); const t = setInterval(load, 5 * 60 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, [userId]);
  useEffect(() => {
    if (!photoMode || photos.length < 2) return;
    const timer = setInterval(() => {
      if (transitioning.current) return;
      const nextIndex = (photoIndex + 1) % photos.length; const image = new Image();
      image.onload = () => { transitioning.current = true; setPhotoIndex(nextIndex); setFrontLayer(layer => 1 - layer); setTimeout(() => { transitioning.current = false; }, 1600); };
      image.src = photos[nextIndex].url;
    }, 25000);
    return () => clearInterval(timer);
  }, [photoMode, photos, photoIndex]);

  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true }).format(now);
  const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }).format(now);
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(now)) % 24;
  const night = hour >= 22 || hour < 6;
  // Slow drift of the content to avoid burn-in.
  const m = now.getMinutes();
  const dx = ((m * 7) % 40) - 20, dy = ((m * 11) % 30) - 15;

  if (photoMode && photos.length) {
    const backIndex = (photoIndex - 1 + photos.length) % photos.length;
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#000', color: C.text, fontFamily: 'Roboto, system-ui, sans-serif', opacity: night ? 0.35 : 1, transition: 'opacity 2s', overflow: 'hidden' }}>
        {[0, 1].map((layer) => { const p = photos[frontLayer === layer ? photoIndex : backIndex]; const ratio = p.width / p.height; const fit = ratio >= 1.5 && ratio <= 2.0 ? 'cover' : 'contain'; return <img key={layer} src={p.url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit, opacity: frontLayer === layer ? 1 : 0, transform: frontLayer === layer ? 'scale(1.06)' : 'scale(1)', transition: 'opacity 1.5s ease-in-out, transform 25s linear', background: '#000' }} />; })}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.55), transparent 42%)' }} />
        <div style={{ position: 'absolute', left: 70, bottom: 55, textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>
          <div style={{ fontSize: 120, fontWeight: 200, lineHeight: 1 }}>{parts.replace(' AM', '').replace(' PM', '')}<span style={{ fontSize: 38, color: C.dim }}> {parts.slice(-2)}</span></div>
          <div style={{ fontSize: 34, color: C.dim, marginTop: 8 }}>{date}</div>
          {wx && <div style={{ fontSize: 30, color: C.dim, marginTop: 8 }}>{WX_ICON(wx.code)} {wx.temp}°</div>}
          {!hideCalendar && next && <div style={{ fontSize: 26, color: C.dim, marginTop: 10 }}>Next: <span style={{ color: C.text }}>{next.title}</span> · {next.when}</div>}
          {showHint && <div style={{ fontSize: 22, color: C.dim, marginTop: 14 }}>Press Select for your morning</div>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Roboto, system-ui, sans-serif', opacity: night ? 0.35 : 1, transition: 'opacity 2s' }}>
      <div style={{ textAlign: 'center', transform: `translate(${dx}px, ${dy}px)`, transition: 'transform 20s linear' }}>
        <div style={{ fontSize: 220, fontWeight: 200, lineHeight: 1 }}>{parts.replace(' AM', '').replace(' PM', '')}<span style={{ fontSize: 60, color: C.dim }}> {parts.slice(-2)}</span></div>
        <div style={{ fontSize: 48, color: C.dim, marginTop: 12 }}>{date}</div>
        {wx && <div style={{ fontSize: 42, color: C.dim, marginTop: 20 }}>{WX_ICON(wx.code)} {wx.temp}°</div>}
        {!hideCalendar && next && <div style={{ fontSize: 34, color: C.dim, marginTop: 32 }}>Next: <span style={{ color: C.text }}>{next.title}</span> · {next.when}</div>}
        {showHint && <div style={{ fontSize: 26, color: '#4a5870', marginTop: 56 }}>Press Select for your morning</div>}
      </div>
    </div>
  );
};

export default Ambient;
