import React from 'react';
import { Box, Typography, Grid } from '@mui/material';
import { format } from 'date-fns';
import NetWorthWidget from '../components/home/NetWorthWidget';
import YesterdayAndAveragesWidget from '../components/home/YesterdayAndAveragesWidget';
import InsightsFeed from '../components/home/InsightsFeed';
import RecoveryRing from '../components/home/RecoveryRing';
import BriefingCard from '../components/home/BriefingCard';
import StreakBadges from '../components/home/StreakBadges';
import AddTaskWidget from '../components/home/AddTaskWidget';
import MorningBriefingPanel from '../components/home/MorningBriefingPanel';
import DynamicCheckIn from '../components/home/DynamicCheckIn';
import TopRecommendations from '../components/home/TopRecommendations';

import { etNow } from '../lib/et';
const getGreeting = (): string => {
  const hour = etNow().getHours();
  if (hour >= 4 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 22) return 'Good evening';
  return 'Hey';
};

const HomePage: React.FC = () => {
  return (
    <Box>
      {/* Greeting + streak badges (top-right) */}
      <Box sx={{ mb: { xs: 2, sm: 3 }, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
        <Box>
          <Typography variant="h4" fontWeight={700} sx={{ fontSize: { xs: '1.5rem', sm: '2rem' } }}>
            {getGreeting()}, Harry
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {format(etNow(), 'EEEE, MMMM d, yyyy')}
          </Typography>
        </Box>
        <StreakBadges />
      </Box>

      {/* ── TODAY-FOCUSED TOP SECTION ─────────────────────────────────────── */}
      {/* 1. AI morning briefing text  2. Recovery | Net worth | Yesterday */}
      <Box sx={{ mb: { xs: 3, sm: 4 } }}>
        <Box sx={{ mb: 2.5 }}>
          <BriefingCard />
        </Box>

        <Grid container spacing={{ xs: 1.5, sm: 2 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <RecoveryRing />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <NetWorthWidget />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }} sx={{ minWidth: 0 }}>
            <YesterdayAndAveragesWidget />
          </Grid>
        </Grid>
      </Box>

      {/* ── MORNING BRIEFING OVERVIEW PANEL ───────────────────────────────── */}
      {/* Live data: recovery badge, today's events, top tasks, nutrition, recs, weather */}
      <Box sx={{ mb: { xs: 3, sm: 3.5 } }}>
        <MorningBriefingPanel />
      </Box>

      {/* ── DAILY CHECK-IN ────────────────────────────────────────────────── */}
      {/* Dynamic check-in items surfaced from real data */}
      <Box sx={{ mb: { xs: 3, sm: 3.5 } }}>
        <DynamicCheckIn />
      </Box>

      {/* ── EVERYTHING ELSE ───────────────────────────────────────────────── */}
      <Grid container spacing={{ xs: 2, sm: 2.5 }}>
        <Grid size={{ xs: 12 }}>
          <AddTaskWidget />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <TopRecommendations />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <InsightsFeed limit={8} />
        </Grid>
      </Grid>
    </Box>
  );
};

export default HomePage;
