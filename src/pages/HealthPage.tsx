import React, { useState } from 'react';
import { Box, Tabs, Tab, Grid } from '@mui/material';
import RecoveryRing from '../components/home/RecoveryRing';
import SleepWidget from '../components/home/SleepWidget';
import MealsCaloriesWidget from '../components/home/MealsCaloriesWidget';
import LatestWorkoutCard from '../components/workouts/LatestWorkoutCard';
import InsightsFeed from '../components/home/InsightsFeed';
import SleepPage from './SleepPage';
import NutritionPage from './NutritionPage';
import WorkoutsPage from './WorkoutsPage';

const HealthPage: React.FC = () => {
  const [tab, setTab] = useState(0);

  return (
    <Box>
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        sx={{ mb: 3, borderBottom: '1px solid rgba(255,255,255,0.08)' }}
      >
        <Tab label="Overview" />
        <Tab label="Sleep" />
        <Tab label="Nutrition" />
        <Tab label="Fitness" />
      </Tabs>

      {tab === 0 && (
        <Box>
          <Grid container spacing={{ xs: 1.5, sm: 2 }} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <RecoveryRing />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <SleepWidget />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <MealsCaloriesWidget />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <LatestWorkoutCard />
            </Grid>
          </Grid>
          <InsightsFeed limit={12} />
        </Box>
      )}

      {tab === 1 && <SleepPage />}
      {tab === 2 && <NutritionPage />}
      {tab === 3 && <WorkoutsPage />}
    </Box>
  );
};

export default HealthPage;
