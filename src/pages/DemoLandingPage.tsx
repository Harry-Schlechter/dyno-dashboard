import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, Button, Card, Stack, Chip, Divider } from '@mui/material';
import {
  ArrowForward,
  ArrowDownward,
  Insights,
  RecordVoiceOver,
  Extension,
  AutoAwesome,
  Timeline,
  Storage,
  Forum,
  Tv,
  Hub,
  Lock,
  ChatBubbleOutline,
  Restaurant,
  EventAvailable,
  Phone,
  Language,
} from '@mui/icons-material';

const ACCENT = '#5B8DEF';
const SOFT = 'rgba(91,141,239,0.12)';

/**
 * Portfolio landing page for the public demo. Explains what the system is and
 * why it's interesting before dropping a visitor into a dashboard full of
 * numbers they have no context for.
 *
 * Only routed under /sample (see lib/demoMode.ts). Router links are relative to
 * the /sample basename, so navigate('/') lands on /sample, not the real app.
 */

const MOMENTS = [
  {
    icon: Restaurant,
    label: 'Log it in plain words',
    you: 'chicken salad bowl with quinoa for lunch',
    dyno: 'Logged. Calories and protein are added to today.',
  },
  {
    icon: EventAvailable,
    label: 'File the day',
    you: 'Move my 3pm to Thursday and remind me to renew my passport.',
    dyno: 'Filed: meeting moved, reminder added.',
  },
  {
    icon: Tv,
    label: 'Run the living room',
    you: 'Play Lost on Hulu.',
    dyno: 'Playing it on the TV now.',
  },
  {
    icon: Lock,
    label: 'Every booking waits for my yes',
    you: 'Book dinner for two on Friday.',
    dyno: "Here's the plan: where, when, which card. Reply yes and I'll do it.",
  },
  {
    icon: Phone,
    label: 'It makes the call',
    you: 'Call the cable company and get my bill down.',
    dyno: "Plan ready: what I'll say and what I won't. Approve it and I'll dial.",
  },
  {
    icon: Timeline,
    label: 'It grades itself',
    you: null,
    dyno: "This morning's forecast is up. Yesterday's was scored against my real data.",
  },
];

const LANES = [
  {
    icon: ChatBubbleOutline,
    title: 'Where I talk to it',
    lead: 'Same agent, same memory, five doors.',
    chips: ['iMessage', 'Voice', 'Dashboard', 'TV', 'Chrome'],
  },
  {
    icon: Hub,
    title: 'One agent, many skills',
    lead: 'One assistant, not a team of bots. It loads the know-how a question needs.',
    chips: ['Money', 'Training', 'Nutrition', 'Travel', 'Schedule', 'Career', 'Wellness'],
  },
  {
    icon: Language,
    title: 'What it can do',
    lead: 'The things it can actually do for me.',
    chips: ['Web search', 'Browser', 'Phone calls', 'TV', 'Calendar'],
    gate: 'Anything that books, buys, pays, sends or cancels waits for my yes, and is logged.',
  },
  {
    icon: Storage,
    title: 'What it knows',
    lead: 'Syncs on its own. Forecasts are graded against reality.',
    chips: ['Sleep & workouts', 'Bank feed', 'Calendar', 'Forecasts', 'Morning briefing'],
  },
];

const PILLARS = [
  {
    icon: Storage,
    title: 'Ingest',
    body: 'Wearables, bank feed and calendar sync themselves. Everything else I just type or say.',
  },
  {
    icon: Insights,
    title: 'Observe',
    body: 'It reads across sleep, money and training at once, and writes down what stands out.',
  },
  {
    icon: Timeline,
    title: 'Predict & self-score',
    body: 'It forecasts the day, the week and the months ahead, then grades itself. Misses included.',
  },
  {
    icon: RecordVoiceOver,
    title: 'Act',
    body: 'Web, phone calls, TV, calendar. Anything that counts only happens after I approve it.',
  },
];

const HIGHLIGHTS = [
  {
    label: 'Cross-domain observation',
    to: '/patterns',
    body: 'Resting heart rate, HRV and skin temperature become one sentence: "you were run down last week." No single chart says that.',
  },
  {
    label: 'Forecasts that grade themselves',
    to: '/patterns',
    body: 'Predicted ahead of time, scored against what really happened. A hit rate you can audit is the difference between insight and horoscope.',
  },
  {
    label: 'Anomaly explanation',
    to: '/finances',
    body: 'Not just "you spent more": which category, against what baseline, and which charges opened the gap.',
  },
  {
    label: 'Agent-generated pages',
    to: '/artifacts',
    body: 'The agent writes whole pages into the app, like trip plans and project hubs, tracked as real rows it can also archive.',
  },
];

const STACK = ['React', 'TypeScript', 'MUI', 'Supabase / Postgres', 'Recharts', 'Claude (Anthropic)', 'OpenClaw', 'Retell', 'SimpleFIN', 'Netlify', 'Chrome MV3', 'Mac mini M6'];

const IconBadge: React.FC<{ icon: React.ElementType }> = ({ icon: Icon }) => (
  <Box
    sx={{
      width: 36, height: 36, borderRadius: 2, flexShrink: 0,
      display: 'grid', placeItems: 'center',
      bgcolor: SOFT, color: ACCENT,
    }}
  >
    <Icon fontSize="small" />
  </Box>
);

const Bubble: React.FC<{ from: 'you' | 'dyno'; children: React.ReactNode }> = ({ from, children }) => (
  <Box
    sx={{
      alignSelf: from === 'you' ? 'flex-end' : 'flex-start',
      maxWidth: '90%',
      px: 1.5, py: 1,
      borderRadius: 2.5,
      borderBottomRightRadius: from === 'you' ? 4 : undefined,
      borderBottomLeftRadius: from === 'dyno' ? 4 : undefined,
      bgcolor: from === 'you' ? 'rgba(91,141,239,0.2)' : 'rgba(255,255,255,0.06)',
      overflowWrap: 'anywhere',
    }}
  >
    <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{children}</Typography>
  </Box>
);

const Connector: React.FC = () => (
  <Box
    sx={{
      display: 'grid', placeItems: 'center', flexShrink: 0,
      width: { xs: '100%', lg: 32 }, height: { xs: 28, lg: 'auto' },
      color: ACCENT,
    }}
  >
    <ArrowDownward sx={{ display: { xs: 'block', lg: 'none' } }} />
    <ArrowForward sx={{ display: { xs: 'none', lg: 'block' } }} />
  </Box>
);

const DemoLandingPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        backgroundImage: `radial-gradient(900px 420px at 15% -5%, ${ACCENT}3D, transparent 70%)`,
        backgroundRepeat: 'no-repeat',
        px: { xs: 2.5, md: 6 },
        py: { xs: 5, md: 8 },
        overflowX: 'hidden',
      }}
    >
      <Box sx={{ maxWidth: 1000, mx: 'auto' }}>

        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <Chip
          label="Live demo · every number below is fabricated"
          size="small"
          sx={{ mb: 3, bgcolor: SOFT, color: ACCENT, fontWeight: 600, maxWidth: '100%' }}
        />

        <Typography variant="h1" sx={{ fontWeight: 800, letterSpacing: '-0.02em', mb: 2 }}>
          Dyno
        </Typography>

        <Typography variant="h4" sx={{ fontWeight: 700, maxWidth: 720, lineHeight: 1.3, mb: 1.5 }}>
          An AI that keeps track of my whole life, and asks before it acts.
        </Typography>

        <Typography variant="h6" sx={{ color: 'text.secondary', fontWeight: 400, maxWidth: 680, lineHeight: 1.6, mb: 3 }}>
          Text it, talk to it, or glance at the TV. It logs my meals and money, spots patterns I
          would miss, and predicts what is coming.
        </Typography>

        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ mb: 4 }}>
          {['One agent', 'Five ways to reach it', 'Nothing real happens without my yes'].map(t => (
            <Chip key={t} label={t} variant="outlined" sx={{ borderColor: `${ACCENT}66`, color: 'text.primary' }} />
          ))}
        </Stack>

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

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 8 }}>
          No login, nothing to install. The demo runs against an in-memory fixture — there is no
          database behind it and no real data in it.
        </Typography>

        {/* ── See it in action ─────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>See it in action</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          The kind of things I actually ask it. Wording is illustrative.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' },
            gap: 2,
            mb: 8,
          }}
        >
          {MOMENTS.map(({ icon, label, you, dyno }) => (
            <Card key={label} sx={{ p: 2.5, minWidth: 0, '&:hover': { transform: 'none' } }}>
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.75 }}>
                <IconBadge icon={icon} />
                <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{label}</Typography>
              </Stack>
              <Stack spacing={1}>
                {you && <Bubble from="you">{you}</Bubble>}
                <Bubble from="dyno">{dyno}</Bubble>
              </Stack>
            </Card>
          ))}
        </Box>

        {/* ── Architecture ─────────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>How it is put together</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Four layers. I talk to the agent, the agent uses tools, the tools read and write the data.
        </Typography>

        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          alignItems="stretch"
          sx={{ mb: 2 }}
        >
          {LANES.map(({ icon, title, lead, chips, gate }, i) => (
            <React.Fragment key={title}>
              {i > 0 && <Connector />}
              <Card
                sx={{
                  p: 2.5, flex: 1, minWidth: 0,
                  borderTop: `3px solid ${ACCENT}`,
                  '&:hover': { transform: 'none' },
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.25 }}>
                  <IconBadge icon={icon} />
                  <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.08em' }}>
                    {i + 1}
                  </Typography>
                </Stack>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75, fontSize: '1.05rem' }}>{title}</Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6, mb: chips.length || gate ? 1.5 : 0 }}>
                  {lead}
                </Typography>
                {chips.length > 0 && (
                  <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75}>
                    {chips.map(c => (
                      <Chip key={c} label={c} size="small" sx={{ bgcolor: SOFT, color: ACCENT, fontWeight: 600 }} />
                    ))}
                  </Stack>
                )}
                {gate && (
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="flex-start"
                    sx={{ p: 1.25, borderRadius: 2, border: `1px dashed ${ACCENT}`, bgcolor: SOFT }}
                  >
                    <Lock sx={{ color: ACCENT, fontSize: 18, mt: 0.25, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ lineHeight: 1.5, fontWeight: 600 }}>{gate}</Typography>
                  </Stack>
                )}
              </Card>
            </React.Fragment>
          ))}
        </Stack>

        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 8 }}>
          It runs around the clock on an Apple Mac mini M6, and everything is pinned to Eastern time.
        </Typography>

        {/* ── How it works ─────────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>What it does all day</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Four stages, running continuously.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
            gap: 2,
            mb: 8,
          }}
        >
          {PILLARS.map(({ icon, title, body }, i) => (
            <Card key={title} sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
                <IconBadge icon={icon} />
                <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.08em' }}>
                  Stage {i + 1}
                </Typography>
              </Stack>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>{title}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>{body}</Typography>
            </Card>
          ))}
        </Box>

        {/* ── What to look at ──────────────────────────────────────────── */}
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>What's worth looking at</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          If you only have two minutes, these four things are the point of the project.
        </Typography>

        <Stack spacing={1.5} sx={{ mb: 8 }}>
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
                <Box sx={{ minWidth: 0 }}>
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
            mb: 8,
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
              Where it lives: one chat with one agent. It also texts me first, with reminders,
              briefings and approval requests.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <AutoAwesome sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>The dashboard</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Charts for health, money and patterns, plus Spaces: pages the agent builds itself.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <Tv sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>The TV</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              A Fire Stick shows a full-screen page. Each morning I talk or type, it files
              everything as I go, and a briefing is ready when I wrap up.
            </Typography>
          </Card>
          <Card sx={{ p: 2.5, '&:hover': { transform: 'none' } }}>
            <RecordVoiceOver sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>Voice</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Hands-free Talk mode on the Mac and iPhone. Same agent, same memory.
            </Typography>
          </Card>
          <Card
            onClick={() => navigate('/extension')}
            sx={{ p: 2.5, cursor: 'pointer', '&:hover': { transform: 'translateY(-2px)' } }}
          >
            <Extension sx={{ color: ACCENT, mb: 1 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>Chrome extension</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
              Capture a page, a selection or a thought from anywhere in the browser.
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
