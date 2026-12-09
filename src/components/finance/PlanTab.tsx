import React, { useMemo } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Stack, Chip, LinearProgress,
} from '@mui/material';
import { TrendingUp, TrendingDown } from '@mui/icons-material';
import {
  XAxis, YAxis, Tooltip as RechartTooltip, ResponsiveContainer,
  CartesianGrid, BarChart, Bar, Legend, ReferenceLine,
} from 'recharts';
import { FinancialAccount, InvestmentHolding, Transaction } from '../../hooks/useFinances';
import { formatCurrency, formatPercent } from '../../lib/formatters';
import { isRealSpend, trailingMonthlyAvgSpend, spendByCategory, expectedMonthlyIncome } from '../../lib/finance';
import { useContributions } from '../../hooks/useContributions';
import { HARRY_BASE_NOW, HARRY_BASE_APR2027, HARRY_RAISE_DATE, EMPLOYER_MATCH_RATE, MATCH_CAP_PCT_OF_BASE, HSA_EMPLOYER_ANNUAL, PLAN_WROS_TARGET } from '../../lib/projection';
import { irsLimits } from '../../lib/irsLimits';
import { actualWrosAverage } from '../../lib/wrosCases';
import ProjectionTool from './ProjectionTool';

import { etNow } from '../../lib/et';
// ─── Constants ──────────────────────────────────────────────────────────────
// Take-home is the real net paycheck (after 401k + HSA pre-tax deductions),
// pulled from the shared income constant so a raise updates it in one place.
const TAKE_HOME = expectedMonthlyIncome(); // $8,685/mo post-raise 2026-09
const PLAN_401K_PCT = 0.06;                // employee deferral, % of base
const PLAN_HSA_TOTAL = 4500;               // 2027 HSA total: employee + employer
const PLAN_HSA_EMPLOYEE_MONTHLY = (PLAN_HSA_TOTAL - HSA_EMPLOYER_ANNUAL) / 12;
const PLAN_HSA_EMPLOYER_MONTHLY = HSA_EMPLOYER_ANNUAL / 12;

// ─── Helpers ─────────────────────────────────────────────────────────────────
const fmtK = (v: number) => `$${(v / 1000).toFixed(0)}k`;

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <Box sx={{ bgcolor: '#0d1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 2, p: 1.5, minWidth: 160 }}>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5, fontWeight: 600 }}>{label}</Typography>
      {payload.map((entry: any) => (
        <Box key={entry.dataKey} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.25 }}>
          <Typography variant="body2" sx={{ color: entry.color }}>{entry.name}</Typography>
          <Typography variant="body2" fontWeight={600}>{formatCurrency(entry.value)}</Typography>
        </Box>
      ))}
    </Box>
  );
};


// ─── Props ────────────────────────────────────────────────────────────────────
interface PlanTabProps {
  transactions: Transaction[];
  accounts: FinancialAccount[];
  monthlySpending: Array<{ month: string; category: string; total: number }>;
  holdings?: InvestmentHolding[];
}

// ─── Component ───────────────────────────────────────────────────────────────
const PlanTab: React.FC<PlanTabProps> = ({ transactions, accounts, monthlySpending, holdings }) => {
  const today = useMemo(() => etNow(), []);
  const currentMonthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const { byMonth: contributions } = useContributions();

  const base = (today.getFullYear() > HARRY_RAISE_DATE.year
    || (today.getFullYear() === HARRY_RAISE_DATE.year && today.getMonth() + 1 >= HARRY_RAISE_DATE.month))
    ? HARRY_BASE_APR2027 : HARRY_BASE_NOW;
  const grossMonthly = base / 12;
  const plan401kMonthly = base * PLAN_401K_PCT / 12;
  const planMatchMonthly = EMPLOYER_MATCH_RATE * Math.min(plan401kMonthly, MATCH_CAP_PCT_OF_BASE * base / 12);
  const hsaLimitThisYear = irsLimits(today.getFullYear()).hsaSelf;
  const spendBudget = TAKE_HOME - PLAN_WROS_TARGET;

  // Section 1 — current month spend
  const actualSpendThisMonth = useMemo(() => {
    return transactions
      .filter(t => t.date.startsWith(currentMonthKey) && isRealSpend(t))
      .reduce((s, t) => s + Math.abs(t.amount), 0);
  }, [transactions, currentMonthKey]);

  const trailing3Avg = useMemo(() => trailingMonthlyAvgSpend(transactions, today, 3), [transactions, today]);
  const vsAvgPct = trailing3Avg > 0 ? ((actualSpendThisMonth - trailing3Avg) / trailing3Avg) * 100 : null;

  const spendingMoneyRemaining = spendBudget - actualSpendThisMonth;
  const leftToSaveSoFar = TAKE_HOME - actualSpendThisMonth;
  const spendColor = actualSpendThisMonth <= spendBudget * 1.1
    ? '#4CAF50'
    : actualSpendThisMonth <= spendBudget * 1.25
      ? '#FF9800'
      : '#F44336';

  // Real contributions from the DB (agent-maintained `contributions` table).
  const contribData = useMemo(() => {
    return (contributions || []).map(c => ({
      month: new Date(c.month + '-01T00:00:00').toLocaleString('en-US', { month: 'short' }),
      '401k': c['401k'],
      employer_match: c.employer_match,
      hsa: c.hsa,
      hsa_employer: c.hsa_employer,
      wros: c.wros,
    }));
  }, [contributions]);

  // Past-year totals per account (sum of up to the last 12 months).
  const yearTotals = useMemo(() => {
    const last12 = contribData.slice(-12);
    return {
      '401k': last12.reduce((s, m) => s + m['401k'], 0),
      match: last12.reduce((s, m) => s + m.employer_match, 0),
      hsa: last12.reduce((s, m) => s + m.hsa + m.hsa_employer, 0),
      wros: last12.reduce((s, m) => s + m.wros, 0),
    };
  }, [contribData]);

  const wrosActual = useMemo(() => actualWrosAverage(contributions || [], currentMonthKey), [contributions, currentMonthKey]);

  const currentMonthWros = contribData[contribData.length - 1]?.wros ?? 0;
  const currentMonthLabel = contribData[contribData.length - 1]?.month ?? '';

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <Grid container spacing={2.5}>

      {/* ── S1: Monthly Money Map ── */}
      <Grid size={{ xs: 12 }}>
        <Box sx={{ mb: 1 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Monthly Money Map</Typography>
        </Box>
      </Grid>

      {/* Waterfall summary */}
      <Grid size={{ xs: 12, md: 5 }}>
        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">Cash Flow This Month</Typography>

            {/* Take-home */}
            <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'rgba(91,141,239,0.08)', border: '1px solid rgba(91,141,239,0.2)' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography variant="body2" color="text.secondary">Take-home</Typography>
                <Typography variant="body2" fontWeight={700} color="#5B8DEF">{formatCurrency(TAKE_HOME)}</Typography>
              </Box>
            </Box>

            {/* Pre-tax note */}
            <Box sx={{ mx: 1.5, py: 0.75, borderLeft: '2px solid rgba(255,255,255,0.06)', pl: 1.5 }}>
              <Typography variant="caption" color="text.secondary">Pre-tax, already out of gross (not in take-home): 401k {formatCurrency(plan401kMonthly)} employee + {formatCurrency(planMatchMonthly)} employer match · HSA {formatCurrency(PLAN_HSA_EMPLOYEE_MONTHLY)} employee + {formatCurrency(PLAN_HSA_EMPLOYER_MONTHLY)} employer</Typography>
            </Box>

            {/* Post-take-home contributions */}
            {[
              { label: 'Joint WROS (plan target)', value: PLAN_WROS_TARGET, color: '#FF9800' },
            ].map(row => (
              <Box key={row.label} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1.5, py: 0.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: row.color }} />
                  <Typography variant="body2" color="text.secondary">→ {row.label}</Typography>
                </Box>
                <Typography variant="body2" color="text.secondary">−{formatCurrency(row.value)}</Typography>
              </Box>
            ))}

            <Box sx={{ borderTop: '1px solid rgba(255,255,255,0.06)', my: 1 }} />

            {/* Spending floor */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.5, mb: 0.5 }}>
              <Typography variant="body2" color="text.secondary">Spending budget (take-home − WROS target)</Typography>
              <Typography variant="body2" fontWeight={600}>{formatCurrency(spendBudget)}</Typography>
            </Box>

            {/* Actual spend */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.5, mb: 0.5 }}>
              <Typography variant="body2" color="text.secondary">Spent this month</Typography>
              <Typography variant="body2" fontWeight={600} color={spendColor}>−{formatCurrency(actualSpendThisMonth)}</Typography>
            </Box>

            {/* Income minus spend so far, independent of the WROS target */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1.5, mb: 1.5 }}>
              <Typography variant="body2" color="text.secondary">Left to save so far (take-home − spend)</Typography>
              <Typography variant="body2" fontWeight={600}>{formatCurrency(leftToSaveSoFar)}</Typography>
            </Box>

            {/* Spending money remaining */}
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: `${spendColor}11`, border: `1px solid ${spendColor}33`, textAlign: 'center' }}>
              <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: 1 }}>SPENDING MONEY REMAINING</Typography>
              <Typography variant="h4" fontWeight={800} sx={{ color: spendColor, mt: 0.5 }}>
                {formatCurrency(spendingMoneyRemaining)}
              </Typography>
              {vsAvgPct !== null && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, mt: 0.5 }}>
                  {vsAvgPct >= 0
                    ? <TrendingUp sx={{ fontSize: 14, color: '#F44336' }} />
                    : <TrendingDown sx={{ fontSize: 14, color: '#4CAF50' }} />}
                  <Typography variant="caption" sx={{ color: vsAvgPct >= 0 ? '#F44336' : '#4CAF50', fontWeight: 600 }}>
                    {vsAvgPct >= 0 ? '+' : ''}{vsAvgPct.toFixed(0)}% vs 3-mo avg
                  </Typography>
                </Box>
              )}
            </Box>
          </CardContent>
        </Card>
      </Grid>

      {/* Flow visualization */}
      <Grid size={{ xs: 12, md: 7 }}>
        <Card sx={{ height: '100%' }}>
          <CardContent>
            <Typography variant="overline" color="text.secondary">Monthly Budget Waterfall</Typography>
            <Stack spacing={1.5} sx={{ mt: 2 }}>
              {[
                { label: '401(k) employee', amount: plan401kMonthly, pct: (plan401kMonthly / grossMonthly) * 100, color: '#764ba2', sub: `Pre-tax, ${(PLAN_401K_PCT * 100).toFixed(0)}% of base · +${formatCurrency(planMatchMonthly)} employer match`, basis: 'gross' },
                { label: 'HSA employee', amount: PLAN_HSA_EMPLOYEE_MONTHLY, pct: (PLAN_HSA_EMPLOYEE_MONTHLY / grossMonthly) * 100, color: '#9575CD', sub: `Pre-tax · +${formatCurrency(PLAN_HSA_EMPLOYER_MONTHLY)} employer`, basis: 'gross' },
                { label: 'Take-Home', amount: TAKE_HOME, pct: 100, color: '#5B8DEF', sub: 'Semi-monthly × 2', basis: 'take-home' },
                { label: 'Joint WROS target', amount: PLAN_WROS_TARGET, pct: (PLAN_WROS_TARGET / TAKE_HOME) * 100, color: '#FF9800', sub: 'Post-tax, house fund', basis: 'take-home' },
                { label: 'Spending', amount: actualSpendThisMonth, pct: (actualSpendThisMonth / TAKE_HOME) * 100, color: spendColor, sub: 'Actual this month', basis: 'take-home' },
              ].map(row => (
                <Box key={row.label}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>{row.label}</Typography>
                      <Typography variant="caption" color="text.secondary">{row.sub} · {row.pct.toFixed(0)}% of {row.basis === 'gross' ? `gross (${formatCurrency(grossMonthly)}/mo)` : 'take-home'}</Typography>
                    </Box>
                    <Typography variant="body2" fontWeight={700} sx={{ color: row.color }}>{formatCurrency(row.amount)}</Typography>
                  </Box>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min(row.pct, 100)}
                    sx={{
                      height: 6, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.04)',
                      '& .MuiLinearProgress-bar': { bgcolor: row.color, borderRadius: 3 },
                    }}
                  />
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      </Grid>

      {/* ── S2: Contributions ── */}
      <Grid size={{ xs: 12 }}>
        <Box sx={{ mt: 1, mb: 1 }}>
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Contributions</Typography>
        </Box>
      </Grid>

      {/* Past-year totals per account */}
      <Grid size={{ xs: 12 }}>
        <Grid container spacing={1.5}>
          {/* 401(k) */}
          <Grid size={{ xs: 6, md: 3 }}>
            <Card sx={{ borderLeft: '3px solid #764ba2', '&:hover': { transform: 'none' } }}>
              <CardContent sx={{ '&:last-child': { pb: 1.5 } }}>
                <Typography variant="caption" color="text.secondary">401(k) · past 12mo</Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: '#764ba2', mt: 0.5 }}>{formatCurrency(yearTotals['401k'])}</Typography>
                <Box sx={{ mt: 1 }}>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min((yearTotals['401k'] / (plan401kMonthly * 12)) * 100, 100)}
                    sx={{ height: 4, borderRadius: 2, bgcolor: 'rgba(118,75,162,0.15)', '& .MuiLinearProgress-bar': { bgcolor: '#764ba2', borderRadius: 2 } }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                    {formatCurrency(yearTotals['401k'])} / {formatCurrency(plan401kMonthly * 12)} · plan ({(PLAN_401K_PCT * 100).toFixed(0)}% of base)
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    + {formatCurrency(yearTotals.match)} employer match
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          {/* HSA */}
          <Grid size={{ xs: 6, md: 3 }}>
            <Card sx={{ borderLeft: '3px solid #9575CD', '&:hover': { transform: 'none' } }}>
              <CardContent sx={{ '&:last-child': { pb: 1.5 } }}>
                <Typography variant="caption" color="text.secondary">HSA · past 12mo</Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: '#9575CD', mt: 0.5 }}>{formatCurrency(yearTotals.hsa)}</Typography>
                <Box sx={{ mt: 1 }}>
                  <LinearProgress
                    variant="determinate"
                    value={Math.min((yearTotals.hsa / hsaLimitThisYear) * 100, 100)}
                    sx={{ height: 4, borderRadius: 2, bgcolor: 'rgba(149,117,205,0.15)', '& .MuiLinearProgress-bar': { bgcolor: '#9575CD', borderRadius: 2 } }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                    {formatCurrency(yearTotals.hsa)} / {formatCurrency(hsaLimitThisYear)} · {today.getFullYear()} self limit, incl. employer
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
          {/* Roth IRA */}
          <Grid size={{ xs: 6, md: 3 }}>
            <Card sx={{ borderLeft: '3px solid #90CAF9', '&:hover': { transform: 'none' } }}>
              <CardContent sx={{ '&:last-child': { pb: 1.5 } }}>
                <Typography variant="caption" color="text.secondary">Roth IRA</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  No new contributions (liquidity for house); balance compounds.
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          {/* Joint WROS */}
          <Grid size={{ xs: 6, md: 3 }}>
            <Card sx={{ borderLeft: '3px solid #FF9800', '&:hover': { transform: 'none' } }}>
              <CardContent sx={{ '&:last-child': { pb: 1.5 } }}>
                <Typography variant="caption" color="text.secondary">Joint WROS · past 12mo</Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: '#FF9800', mt: 0.5 }}>{formatCurrency(yearTotals.wros)}</Typography>
                <Box sx={{ mt: 0.75 }}>
                  <Typography variant="caption" sx={{ color: currentMonthWros >= PLAN_WROS_TARGET ? '#4CAF50' : '#FF9800', display: 'block', mb: 0.5 }}>
                    {currentMonthLabel}: {formatCurrency(currentMonthWros)} / {formatCurrency(PLAN_WROS_TARGET)}
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={PLAN_WROS_TARGET > 0 ? Math.min((currentMonthWros / PLAN_WROS_TARGET) * 100, 100) : 0}
                    sx={{ height: 4, borderRadius: 2, bgcolor: 'rgba(255,152,0,0.15)', '& .MuiLinearProgress-bar': { bgcolor: currentMonthWros >= PLAN_WROS_TARGET ? '#4CAF50' : '#FF9800', borderRadius: 2 } }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                    monthly target
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Grid>

      {/* Contributions over the past year */}
      <Grid size={{ xs: 12 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>Contributions by month — past year</Typography>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={contribData} barSize={8} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="month" stroke="rgba(255,255,255,0.12)" tickLine={false} tick={{ fill: '#8b96a5', fontSize: 11 }} />
                <YAxis stroke="rgba(255,255,255,0.12)" tickLine={false} tick={{ fill: '#8b96a5', fontSize: 11 }} tickFormatter={fmtK} />
                <RechartTooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11, color: '#8b96a5' }} />
                <Bar dataKey="401k" name="401(k)" fill="#764ba2" radius={[2, 2, 0, 0]} />
                <Bar dataKey="hsa" name="HSA" fill="#9575CD" radius={[2, 2, 0, 0]} />
                <Bar dataKey="wros" name="WROS" fill="#FF9800" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </Grid>

      {/* ── Financial-future projection (interactive) ── */}
      <Grid size={{ xs: 12 }}>
        <ProjectionTool accounts={accounts} holdings={holdings} wrosActual={wrosActual} actualSpend={trailing3Avg} />
      </Grid>

    </Grid>
  );
};

export default PlanTab;
