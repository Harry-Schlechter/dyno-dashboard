import React from 'react';
import { Fab, Tooltip, Box } from '@mui/material';
import { Mic } from '@mui/icons-material';
import { useAuth } from '../../lib/auth';
import { isDemo } from '../../lib/demoMode';

// Global bottom-right control on every dashboard page (owner-only):
//   mic → the full /voice interface
// Hidden while already on /voice.
const VoiceButton: React.FC = () => {
  const { user } = useAuth();

  if (user?.role !== 'owner') return null;
  // Hidden in the demo: duplicates the SurfaceSwitcher's Voice link for a public visitor.
  if (isDemo()) return null;

  const gradient = (theme: any) => `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`;

  return (
    <Box
      sx={{
        position: 'fixed',
        // Below md this lives in the nav drawer instead (Sidebar) — the corner belongs to the menu button.
        display: { xs: 'none', md: 'flex' },
        bottom: 16,
        right: 16,
        zIndex: (theme) => theme.zIndex.drawer + 2,
      }}
    >
      <Tooltip title="Talk to Dyno" placement="bottom">
        <Fab
          aria-label="Talk to Dyno"
          onClick={() => window.open('https://harrys-mac-mini.tailafee7c.ts.net', '_blank')}
          sx={{
            width: { xs: 48, sm: 56 }, height: { xs: 48, sm: 56 },
            background: gradient, color: '#fff',
            boxShadow: '0 6px 20px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08)',
            '&:hover': {
              background: (theme) => `linear-gradient(135deg, ${theme.palette.primary.light}, ${theme.palette.secondary.main})`,
              boxShadow: '0 8px 26px rgba(0,0,0,0.55)',
            },
          }}
        >
          <Mic />
        </Fab>
      </Tooltip>
    </Box>
  );
};

export default VoiceButton;
