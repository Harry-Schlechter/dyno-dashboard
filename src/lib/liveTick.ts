import { createContext } from 'react';

// Bumped on an interval by TvDashboard when it is shown inside the morning flow. useSupabase refetches live tables silently on each bump.
export const LiveTickContext = createContext<number>(0);

export const LIVE_TABLES = new Set([
  'agent_briefings', 'recovery_scores', 'sleep', 'daily_vitals', 'daily_logs', 'tasks', 'meals', 'workouts', 'agent_observations',
]);
