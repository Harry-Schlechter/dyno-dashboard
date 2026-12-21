import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { theme } from './theme/theme';
import Layout from './components/layout/Layout';
import AuthGate from './components/AuthGate';
import { AuthProvider } from './lib/auth';
import { Navigate } from 'react-router-dom';
import { useAuth } from './lib/auth';
import HomePage from './pages/HomePage';
import CutPage from './pages/CutPage';
import FinancesPage from './pages/FinancesPage';
import HealthPage from './pages/HealthPage';

import CalendarPage from './pages/CalendarPage';
import JournalPage from './pages/JournalPage';
import SettingsPage from './pages/SettingsPage';
import PatternsPage from './pages/PatternsPage';
import ArtifactsPage from './pages/ArtifactsPage';
import ArtifactViewerPage from './pages/ArtifactViewerPage';
import MemoryPage from './pages/MemoryPage';
import LoginPage from './pages/LoginPage';
import TvPage from './tv/TvPage';
import SharedArtifactPage from './pages/SharedArtifactPage';
import DemoLandingPage from './pages/DemoLandingPage';
import DemoExtensionPage from './pages/DemoExtensionPage';
import DemoTelegramPage from './pages/DemoTelegramPage';
import { IS_DEMO, ROUTER_BASENAME } from './lib/demoMode';

// Demo mode is decided at runtime from the URL path (/sample), not at build
// time — the demo and the real dashboard ship in one bundle and one deploy.
// See lib/demoMode.ts.

const App: React.FC = () => {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <BrowserRouter basename={ROUTER_BASENAME}>
          <Routes>
            {/* Login page (hidden in demo) */}
            {!IS_DEMO && <Route path="/login" element={<LoginPage />} />}

            {/* Portfolio explainer — the demo's front door. */}
            {IS_DEMO && <Route path="/about" element={<DemoLandingPage />} />}


            {/* TV — fullscreen Fire Stick page. Does its own (pairing-based) auth. */}
            {!IS_DEMO && <Route path="/tv" element={<TvPage />} />}

            {/* Shared artifacts — public, unauthenticated; served from a public Storage bucket. */}
            {!IS_DEMO && <Route path="/shared/:id" element={<SharedArtifactPage />} />}

            {/* Everything else — gated unless demo */}
            <Route path="/*" element={
              IS_DEMO ? (
                <Layout>
                  <DashboardRoutes />
                </Layout>
              ) : (
                <AuthGate>
                  <Layout>
                    <DashboardRoutes />
                  </Layout>
                </AuthGate>
              )
            } />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

const DashboardRoutes: React.FC = () => {
  const { user } = useAuth();
  const isGuest = user?.role === 'guest';

  // Guests only see Artifacts.
  const ownerOnly = (el: React.ReactNode) => isGuest ? <Navigate to="/artifacts" replace /> : <>{el}</>;

  return (
    <Routes>
      <Route path="/" element={isGuest ? <Navigate to="/artifacts" replace /> : <HomePage />} />
      <Route path="/health"        element={ownerOnly(<HealthPage />)} />
      <Route path="/nutrition"      element={<Navigate to="/health" replace />} />
      <Route path="/sleep"          element={<Navigate to="/health" replace />} />
      <Route path="/fitness"        element={<Navigate to="/health" replace />} />
      <Route path="/workouts"       element={<Navigate to="/health" replace />} />
      <Route path="/cut"            element={ownerOnly(<CutPage />)} />
      <Route path="/finances"       element={ownerOnly(<FinancesPage />)} />
      <Route path="/tasks"          element={<Navigate to="/" replace />} />
      <Route path="/calendar"       element={ownerOnly(<CalendarPage />)} />
      <Route path="/journal"        element={ownerOnly(<JournalPage />)} />
      <Route path="/memory"         element={ownerOnly(<MemoryPage />)} />
      <Route path="/notes"          element={<Navigate to="/" replace />} />
      <Route path="/settings"      element={<SettingsPage />} />
      <Route path="/patterns"      element={ownerOnly(<PatternsPage />)} />
      <Route path="/correlations"  element={<Navigate to="/patterns" replace />} />
      <Route path="/artifacts"       element={<ArtifactsPage />} />
      <Route path="/artifacts/:slug" element={<ArtifactViewerPage />} />
      {IS_DEMO && <Route path="/telegram" element={<DemoTelegramPage />} />}
      {IS_DEMO && <Route path="/extension" element={<DemoExtensionPage />} />}
    </Routes>
  );
};

export default App;
