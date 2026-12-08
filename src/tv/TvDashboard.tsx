import React, { useEffect, useState } from 'react';
import BriefingCard from '../components/home/BriefingCard';
import RecoveryRing from '../components/home/RecoveryRing';
import NetWorthWidget from '../components/home/NetWorthWidget';
import YesterdayAndAveragesWidget from '../components/home/YesterdayAndAveragesWidget';
import StreakBadges from '../components/home/StreakBadges';
import AddTaskWidget from '../components/home/AddTaskWidget';
import { etNow } from '../lib/et';
import { C } from './ui';

const TvDashboard: React.FC<{ userId: string }> = ({ userId: _userId }) => {
  const [now, setNow] = useState(etNow());

  useEffect(() => {
    const t = setInterval(() => setNow(etNow()), 60_000);
    return () => clearInterval(t);
  }, []);

  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const time = now.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York',
  });
  const date = now.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York',
  });

  return (
    <div style={{
      width: 1920, height: 1080,
      background: C.bg, color: C.text,
      display: 'flex', flexDirection: 'column',
      padding: '24px 40px',
      boxSizing: 'border-box',
      fontFamily: 'Roboto, system-ui, sans-serif',
      overflow: 'hidden',
    }}>

      {/* Top bar ~10% = 108px */}
      <div style={{
        height: 108, flexShrink: 0,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        borderBottom: `1px solid ${C.panel2}`,
        paddingBottom: 16,
        marginBottom: 16,
      }}>
        <div>
          <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1, color: C.text }}>
            {greeting}, Harry 🦕
          </div>
          <div style={{ fontSize: 24, color: C.dim, marginTop: 6 }}>{date}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1, color: C.text, letterSpacing: -1 }}>
            {time}
          </div>
          <StreakBadges />
        </div>
      </div>

      {/* Main area ~75% */}
      <div style={{
        flex: 1, minHeight: 0,
        display: 'flex', gap: 24,
        overflow: 'hidden',
      }}>
        {/* Left column: BriefingCard + AddTaskWidget ~55% */}
        <div style={{ flex: '0 0 55%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
          <div style={{ flex: '0 0 62%', minHeight: 0, overflow: 'hidden' }}>
            <BriefingCard />
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <AddTaskWidget readOnly />
          </div>
        </div>
        {/* Right column: stacked 3 widgets ~45% */}
        <div style={{
          flex: 1, minWidth: 0,
          display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden',
        }}>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><RecoveryRing /></div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><NetWorthWidget /></div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><YesterdayAndAveragesWidget /></div>
        </div>
      </div>
    </div>
  );
};

export default TvDashboard;
