import React, { useState } from 'react';
import { Box, Tabs, Tab } from '@mui/material';
import HealthOverview from '../components/health/HealthOverview';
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
          <HealthOverview />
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
