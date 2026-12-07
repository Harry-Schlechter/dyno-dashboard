import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { C, Empty } from './ui';
import { useTvState } from './useTvState';
import Ambient from './Ambient';
import Morning from './Morning';
import TvDashboard from './TvDashboard';

// Design canvas is 1920x1080; scale it to whatever viewport the Fire Stick reports (often 960x540 @2x,
// or smaller inside Silk's toolbar). `position: fixed` children are relative to this transformed box.
const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const calc = () => Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  const [sc, setSc] = useState(calc());
  useEffect(() => { const f = () => setSc(calc()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0',
        transform: `translate(${(window.innerWidth - 1920 * sc) / 2}px, ${(window.innerHeight - 1080 * sc) / 2}px) scale(${sc})` }}>{children}</div>
    </div>
  );
};

// /tv — the Fire Stick's page. Fullscreen, no dashboard chrome, remote-driven.
// Auth: NOT the login form. `tv.py pair` (on the Mac mini) mints an independent long-lived
// Supabase session with the service key and opens /tv?s=<base64url({a,r})> on the TV. We
// store it with setSession and strip the query param. Nothing depends on the /api proxy.
// NOTE: query param instead of fragment because adb shell strips everything after # (comment char).
const TvPage: React.FC = () => {
  const { user, loading } = useAuth();
  const [pairMsg, setPairMsg] = useState<string | null>(null);
  const { state, ready, setScene } = useTvState(user?.id);

  useEffect(() => {
    document.body.style.cursor = 'none';
    document.body.style.overflow = 'hidden';
    // Check query param ?s= (tv.py uses query param because adb shell strips # as comment)
    // Also check hash for backwards compat with any old links
    const sp = new URLSearchParams(window.location.search);
    const token = sp.get('s') || (/[#&]s=([A-Za-z0-9_-]+)/.exec(window.location.hash)?.[1]);
    if (!token) return;
    setPairMsg('Pairing…');
    (async () => {
      try {
        const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
        const j = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
        const { error } = await supabase.auth.setSession({ access_token: j.a, refresh_token: j.r });
        if (error) throw error;
        window.history.replaceState(null, '', window.location.pathname);
        setPairMsg(null);
        setScene('home');
      } catch (e: any) {
        setPairMsg('Pairing failed: ' + (e?.message || 'bad link') + '. Ask Dyno to pair again.');
      }
    })();
    return () => { document.body.style.cursor = ''; document.body.style.overflow = ''; };
  }, []);

  const shell = (child: React.ReactNode) => (<Stage>
    
    <div style={{ position: 'fixed', inset: 0, background: C.bg, color: C.text, display: 'flex', fontFamily: 'Roboto, system-ui, sans-serif' }}>{child}</div></Stage>
  );

  if (loading || pairMsg === 'Pairing…') return shell(<Empty>Pairing…</Empty>);
  if (!user) return shell(<Empty>
    <div style={{ fontSize: 60, fontWeight: 700, color: C.text }}>Dyno TV</div>
    <div style={{ marginTop: 16 }}>{pairMsg || 'Not paired yet. Ask Dyno: “pair the TV”.'}</div>
  </Empty>);
  if (!ready) return shell(<Empty>Loading…</Empty>);

  // Screensaver (Android DreamService) loads /tv?mode=ambient: always the ambient scene.
  if (new URLSearchParams(window.location.search).get('mode') === 'ambient') {
    return <Stage><Ambient userId={user.id} onStart={() => {}} showHint={false} location={state.config.location} hideCalendar={state.private} /></Stage>;
  }

  switch (state.scene) {
    case 'home':
      return <Stage><TvDashboard userId={user.id} /></Stage>;
    case 'morning':
      return <Stage><Morning key={JSON.stringify(state.params)} userId={user.id} location={state.config.location} initialStep={Number(state.params.step) || 0} onFinish={() => setScene('ambient')} /></Stage>;
    case 'blank':
      return <Stage><div style={{ position: 'fixed', inset: 0, background: '#000' }} /></Stage>;
    case 'ambient':
      return <Stage><Ambient userId={user.id} onStart={() => {}} location={state.config.location} hideCalendar={state.private} /></Stage>;
    default:
      return shell(<Empty>
        <div style={{ fontSize: 56, fontWeight: 700, color: C.text }}>{state.scene}</div>
        <div style={{ marginTop: 12 }}>This scene isn’t built yet.</div>
      </Empty>);
  }
};

export default TvPage;
