import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, Button, Card, Stack, Chip, Divider } from '@mui/material';
import {
  ArrowForward,
  Insights,
  RecordVoiceOver,
  Extension,
  AutoAwesome,
  Timeline,
  Storage,
  Forum,
  Tv,
  Hub,
  VerifiedUser,
  ChatBubbleOutline,
} from '@mui/icons-material';

const ACCENT = '#5B8DEF';

/**
 * Portfolio landing page for the public demo. Explains what the system is and
 * why it's interesting before dropping a visitor into a dashboard full of
 * numbers they have no context for.
 *
 * Only routed under /sample (see lib/demoMode.ts). Router links are relative to
 * the /sample basename, so navigate('/') lands on /sample, not the real app.
 */

const PILLARS = [
  {
    icon: Storage,
    title: 'Ingest',
    body: 'Sleep, vitals and workouts sync from Fitbit / Google Health; spending arrives through a daily bank feed (SimpleFIN) and is auto-categorized; the calendar syncs from Google. Everything else gets typed or spoken in plain language and parsed into structured rows.',
  },
  {
    icon: Insights,
    title: 'Observe',
    body: 'A pattern miner reads across every domain over long windows, computes candidate patterns deterministically, and has Claude write up the ones worth knowing — in plain language, with the evidence attached.',
  },
  {
    icon: Timeline,
    title: 'Predict & self-score',
    body: 'The system commits to forecasts for the day, the week and the months ahead, then grades them against what actually happened. Hit rates are visible, including the misses.',
  },
  {
    icon: RecordVoiceOver,
    title: 'Act',
    body: 'One agent that can search the web, drive a browser, place phone calls and control the living-room TV. Anything that commits real money or speaks for me is proposed, approved by me, executed, and logged first.',
  },
];

const ARCHITECTURE = [
  {
    icon: ChatBubbleOutline,
    title: 'Surfaces',
    body: 'iMessage, voice, the web dashboard, the living-room TV and a Chrome extension. Same agent and same memory behind each one.',
  },
  {
    icon: Hub,
    title: 'One agent, many skills',
    body: 'A single agent, Dyno, on OpenClaw. Domain knowledge lives in skills it loads on demand — money, training, nutrition, travel, schedule, career and more. Long jobs are handed to background sub-agents that report progress and are watched for stalls.',
  },
  {
    icon: VerifiedUser,
    title: 'Tools behind an approval gate',
    body: 'Web: search, plain fetch, then Firecrawl, then a real local Chrome, with a cloud browser as a last resort. Phone calls through Retell. Anything that books, buys, pays, sends or cancels needs my explicit OK and lands in an action log.',
  },
  {
    icon: Storage,
    title: 'Data & forecasts',
    body: 'Supabase / Postgres holds the shared state. Scheduled jobs sync wearables, bank and calendar, then forecast, score the forecasts, and write the morning briefing. Everything is pinned to America/New_York.',
  },
];

const HIGHLIGHTS = [
  {
    label: 'Cross-domain observation',
    to: '/patterns',
    body: 'It connects resting heart rate, HRV and skin temperature into a single "you were run down last week" — a conclusion no individual metric page could reach.',
  },
  {
    label: 'Forecasts that grade themselves',
    to: '/patterns',
    body: 'Recovery, sleep and training are forecast ahead of time and scored once the real data lands. A hit rate you can audit is the difference between insight and horoscope.',
  },
  {
    label: 'Anomaly explanation',
    to: '/finances',
    body: 'Not just "you spent more" — which category, against what baseline, and which specific charges opened the gap.',
  },
  {
    label: 'Agent-generated pages',
    to: '/spaces',
    body: 'Agents write whole React pages into the app — trip plans, project hubs — from a constrained component library.',
  },
];

const STACK = ['React', 'TypeScript', 'MUI', 'Supabase / Postgres', 'Recharts', 'Claude (Anthropic)', 'OpenClaw', 'Retell', 'SimpleFIN', 'Netlify', 'Chrome MV3', 'Mac mini M6'];

const DemoLandingPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', px: { xs: 2.5, md: 6 }, py: { xs: 5, md: 8 } }}>
      <Box sx={{ maxWidth: 1000, mx: 'auto' }}>

        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <Chip
          label="Live demo · every number below is fabricated"
          size="small"
          sx={{ mb: 3, bgcolor: 'rgba(91,141,239,0.12)', color: ACCENT, fontWeight: 600 }}
        />

        <Typography variant="h1" sx={{ fontWeight: 800, letterSpacing: '-0.02em', mb: 2 }}>
          Dyno
        </Typography>

        <Typography variant="h5" sx={{ color: 'text.secondary', maxWidth: 680, lineHeight: 1.6, mb: 1.5 }}>
          A personal operating system built around one AI agent. It watches everything I
          measure — sleep, training, money, mood — tells me what it noticed, and acts on
          the real world when I ask.
        </Typography>

        <Typography variant="body1" sx={{ color: 'text.secondary', maxWidth: 680, lineHeight: 1.7, mb: 4 }}>
          Most quantified-self tools give you dashboards and leave the thinking to you. This one
          does the thinking: it reads across domains that normally never touch, writes down
          patterns worth knowing, forecasts what is coming, and keeps score of how often it was
          right. It answers over iMessage, voice, the TV and this dashboard.
        </Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
          <Button
            variant="contained"
            size="large"
            endIcon={<ArrowForward />}
            onClick={() => navigate('/')}
            sx={{ fontWeight: 600, px: 3, py: 1.25 }}
          >
            Launch the live demo
          </Button>
          <Button
            variant="outlined"
            size="large"
            startIcon={<Insights />}
            onClick={() => navigate('/patterns')}
            sx={{ fontWeight: 600, px: 3, py: 1.25 }}
          >
            Jump to the interesting part
          </Button>
        </Stack>

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 7 }}>
          No login, nothing to install. The demo runs against an in-memory fixture — there is no
          database behind it and no real data in it.
        </Typography>

        {/* ── How it works ─────────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>How it works</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Four stages, running continuously on an Apple Mac mini M6.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
            gap: 2,
            mb: 7,
          }}
        >
          {PILLARS.map(({ icon: Icon, title, body }, i) => (
            <Card key={title} sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
                <Box
                  sx={{
                    width: 34, height: 34, borderRadius: 2,
                    display: 'grid', placeItems: 'center',
                    bgcolor: 'rgba(91,141,239,0.12)', color: ACCENT,
                  }}
                >
                  <Icon fontSize="small" />
                </Box>
                <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.08em' }}>
                  Stage {i + 1}
                </Typography>
              </Stack>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>{title}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>{body}</Typography>
            </Card>
          ))}
        </Box>

        {/* ── Architecture ─────────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>Architecture</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          One agent, not a roster of specialists. In order: surfaces talk to the agent, the agent
          uses tools, and the tools read and write the data.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' },
            gap: 2,
            mb: 7,
          }}
        >
          {ARCHITECTURE.map(({ icon: Icon, title, body }, i) => (
            <Card key={title} sx={{ p: 2.5, borderTop: `3px solid ${ACCENT}`, '&:hover': { transform: 'none' } }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <Icon sx={{ color: ACCENT }} fontSize="small" />
                <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.08em' }}>
                  {i + 1}
                </Typography>
              </Stack>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75, fontSize: '1.05rem' }}>{title}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>{body}</Typography>
            </Card>
          ))}
        </Box>

        {/* ── What to look at ──────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>What's worth looking at</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          If you only have two minutes, these four things are the point of the project.
        </Typography>

        <Stack spacing={1.5} sx={{ mb: 7 }}>
          {HIGHLIGHTS.map(h => (
            <Card
              key={h.label}
              onClick={() => navigate(h.to)}
              sx={{
                p: 2.5, cursor: 'pointer',
                borderLeft: `3px solid ${ACCENT}`,
                '&:hover': { transform: 'translateY(-2px)' },
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 0.5 }}>{h.label}</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6 }}>{h.body}</Typography>
                </Box>
                <ArrowForward sx={{ color: 'text.secondary', flexShrink: 0 }} fontSize="small" />
              </Stack>
            </Card>
          ))}
        </Stack>

        {/* ── Surfaces ─────────────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>Five ways in</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          The dashboard is the visual layer, not the whole system. Most of what it shows was
          captured somewhere else.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
            gap: 2,
            mb: 7,
          }}
        >
          <Card
            sx={{ p: 2.5, gridColumn: { sm: '1 / -1' }, border: `1px solid ${ACCENT}44`, '&:hover': { transform: 'none' } }}
          >
            <Forum sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>
              iMessage <Chip label="primary" size="small" sx={{ ml: 0.5, height: 18, fontSize: 10, bgcolor: 'rgba(91,141,239,0.15)', color: ACCENT }} />
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Where the system actually lives: one conversation with one agent. Type "chicken salad
              bowl" and it becomes structured data. It also starts conversations — reminders,
              briefings and approval requests land here rather than in a separate app.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <AutoAwesome sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>The dashboard</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Charts and detail for health, finances, patterns and more — plus Spaces, where the
              agent publishes pages it wrote itself. React, MUI and Supabase.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <Tv sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>The TV</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              A Fire Stick shows a full-screen page in the living room. The morning flow runs on it:
              I talk or type to the agent, which files each item as I go, and a day synthesis
              (calendar, forecast, briefing) is written once I wrap up.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <RecordVoiceOver sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>Voice</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Hands-free Talk mode on the Mac and iPhone. It is the same agent with the same memory
              and skills as iMessage; anything that needs tools is routed to it.
            </Typography>
          </Card>
          <Card
            onClick={() => navigate('/extension')}
            sx={{ p: 2.5, cursor: 'pointer', '&:hover': { transform: 'translateY(-2px)' } }}
          >
            <Extension sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>Chrome extension</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              A side panel, new-tab page and selection bar: capture a page, a selection or a
              thought into the system from anywhere, without breaking flow to open the app.
            </Typography>
          </Card>
        </Box>

        {/* ── Stack ────────────────────────────────────────────────────── */}
        <Divider sx={{ mb: 3 }} />
        <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.08em' }}>
          Built with
        </Typography>
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ mt: 1.5, mb: 5 }}>
          {STACK.map(s => (
            <Chip key={s} label={s} size="small" variant="outlined" sx={{ color: 'text.secondary' }} />
          ))}
        </Stack>

        <Button
          variant="contained"
          size="large"
          endIcon={<ArrowForward />}
          onClick={() => navigate('/')}
          sx={{ fontWeight: 600, px: 3, py: 1.25, mb: 4 }}
        >
          Launch the live demo
        </Button>

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
          Demo data is generated fresh on each visit and is relative to today, so it never goes stale.
          Any resemblance to a real person's health or finances is coincidental.
        </Typography>
      </Box>
    </Box>
  );
};

export default DemoLandingPage;
