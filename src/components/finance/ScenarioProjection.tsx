import React, { useMemo, useState } from 'react';
import {
  Box, Card, CardContent, Typography, ToggleButton, ToggleButtonGroup, Chip, Alert, Switch, FormControlLabel,
} from '@mui/material';
import {
  LineChart, Line, ComposedChart, Area, XAxis, YAxis, Tooltip as RTooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine,
} from 'recharts';
import { ProjectionResult, PLAN_WROS_TARGET, MILESTONE_LABELS, tableYears, TAX_BENEFITS, PROJECTION_END_YEAR, HOUSING, mortgagePayment, HARRY_BONUS_PCT } from '../../lib/projection';
import {
  SCENARIOS, SCENARIO_LABELS, Scenario, blendedRateRows, ASSET_RETURNS, ASSET_CLASS_LABELS, AssetClass, DEFAULT_WROS_CASH_SLEEVE,
} from '../../lib/returnAssumptions';
import { WrosActual } from '../../lib/wrosCases';

const fmtK = (v: number) => `$${Math.round(v / 1000).toLocaleString()}k`;
const fmtFull = (v: number) => `$${Math.round(v).toLocaleString()}`;
const fmtM = (v: number) => (Math.abs(v) >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : fmtK(v));
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type WrosCase = 'target' | 'actual' | 'stage';

const SCENARIO_COLORS: Record<Scenario, string> = { pessimistic: '#EF7B6E', average: '#5B8DEF', optimistic: '#4CAF50' };
const ACCOUNT_OPTIONS = [
  { key: 'net', label: 'Total' }, { key: 'k401', label: '401(k)' }, { key: 'roth', label: 'Roth' },
  { key: 'hsa', label: 'HSA' }, { key: 'wros', label: 'WROS' },
] as const;
type AccountKey = typeof ACCOUNT_OPTIONS[number]['key'];

const EIGHT_YEAR_MARK = 2034;
const ACCOUNT_COLORS = { k401: '#764ba2', roth: '#90CAF9', hsa: '#9575CD', wros: '#FF9800' } as const;

const COLS = 'minmax(150px, 1.6fr) repeat(5, minmax(72px, 1fr))';

interface Props {
  runs: Record<Scenario, ProjectionResult>;
  wrosCase: WrosCase;
  onWrosCase: (c: WrosCase) => void;
  wrosActual: WrosActual | null;
  wrosCashSleeve: number;
  flatOverride: boolean;
  showAllYears: boolean;
  onShowAllYears: (v: boolean) => void;
}

const ScenarioProjection: React.FC<Props> = ({ runs, wrosCase, onWrosCase, wrosActual, wrosCashSleeve, flatOverride, showAllYears, onShowAllYears }) => {
  const [account, setAccount] = useState<AccountKey>('net');

  const rateRows = useMemo(() => blendedRateRows(), []);

  const chartData = useMemo(
    () => runs.average.series.map((p, i) => ({
      year: p.year,
      pessimistic: runs.pessimistic.series[i][account],
      average: p[account],
      optimistic: runs.optimistic.series[i][account],
    })),
    [runs, account],
  );

  const netWorthData = useMemo(
    () => runs.average.series.map((p, i) => ({
      year: p.year, k401: p.k401, roth: p.roth, hsa: p.hsa, wros: p.wros, average: p.net,
      pessimistic: runs.pessimistic.series[i].net, optimistic: runs.optimistic.series[i].net,
    })),
    [runs],
  );

  const headline = useMemo(() => {
    const at = (y: number) => {
      const i = runs.average.series.findIndex(p => p.year === `${y}`);
      return i < 0 ? null : { year: y, avg: runs.average.series[i].net, lo: runs.pessimistic.series[i].net, hi: runs.optimistic.series[i].net };
    };
    return [2030, 2034, 2040, 2050, PROJECTION_END_YEAR].map(at).filter(Boolean) as { year: number; avg: number; lo: number; hi: number }[];
  }, [runs]);

  const years = useMemo(() => {
    const first = Number(runs.average.series[0]?.year ?? 2026);
    return new Set(tableYears(first, showAllYears));
  }, [runs, showAllYears]);

  return (
    <Card sx={{ mb: 2, '&:hover': { transform: 'none' } }}>
      <CardContent>
        <Typography variant="subtitle2">Where we'll be — pessimistic / average / optimistic returns</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
          Year-end balances from now through {PROJECTION_END_YEAR} (Harry age 60), using the allocations below (defaults = the plan). Nominal dollars, pre-tax, no inflation adjustment; taxes are a flat effective rate; no student loans are modeled. A {fmtFull(HOUSING.homePrice * HOUSING.downPaymentPct / 100)} down payment is withdrawn from WROS in Jan {HOUSING.buyYM[0]}.
          Tax assumptions into WROS: {TAX_BENEFITS.refunds.map(r => `${fmtFull(r.amount)} refund in ${MONTH_ABBR[r.ym[1] - 1]} ${r.ym[0]}`).join(', ')}; plus +{fmtFull(TAX_BENEFITS.monthlyNetPayBoost.amount)}/mo take-home from withholding, {MONTH_ABBR[TAX_BENEFITS.monthlyNetPayBoost.fromYM[1] - 1]} {TAX_BENEFITS.monthlyNetPayBoost.fromYM[0]} through {MONTH_ABBR[TAX_BENEFITS.monthlyNetPayBoost.throughYM[1] - 1]} {TAX_BENEFITS.monthlyNetPayBoost.throughYM[0]}; nothing after that.
        </Typography>

        {/* Net worth headline + chart */}
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Total net worth</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
          {headline.map(h => (
            <Box key={h.year} sx={{ px: 1.25, py: 0.75, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 1.5, minWidth: 120 }}>
              <Typography variant="caption" color="text.secondary">{h.year}</Typography>
              <Typography variant="body1" fontWeight={800} sx={{ color: SCENARIO_COLORS.average, lineHeight: 1.2 }}>{fmtM(h.avg)}</Typography>
              <Typography variant="caption" sx={{ fontSize: '0.62rem', color: 'text.secondary' }}>{fmtM(h.lo)} – {fmtM(h.hi)}</Typography>
            </Box>
          ))}
        </Box>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={netWorthData} margin={{ right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="year" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} interval={4} />
            <YAxis tickFormatter={fmtM} stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} width={56} />
            <RTooltip formatter={(v: any) => fmtFull(v)} contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area type="monotone" dataKey="wros" stackId="nw" name="WROS (avg)" stroke={ACCOUNT_COLORS.wros} fill={`${ACCOUNT_COLORS.wros}55`} />
            <Area type="monotone" dataKey="k401" stackId="nw" name="401(k) (avg)" stroke={ACCOUNT_COLORS.k401} fill={`${ACCOUNT_COLORS.k401}55`} />
            <Area type="monotone" dataKey="roth" stackId="nw" name="Roth (avg)" stroke={ACCOUNT_COLORS.roth} fill={`${ACCOUNT_COLORS.roth}55`} />
            <Area type="monotone" dataKey="hsa" stackId="nw" name="HSA (avg)" stroke={ACCOUNT_COLORS.hsa} fill={`${ACCOUNT_COLORS.hsa}55`} />
            <Line type="monotone" dataKey="pessimistic" name="Total — pessimistic" stroke={SCENARIO_COLORS.pessimistic} strokeWidth={1.75} strokeDasharray="5 3" dot={false} />
            <Line type="monotone" dataKey="average" name="Total — average" stroke={SCENARIO_COLORS.average} strokeWidth={2.5} dot={false} />
            <Line type="monotone" dataKey="optimistic" name="Total — optimistic" stroke={SCENARIO_COLORS.optimistic} strokeWidth={1.75} strokeDasharray="5 3" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, mb: 0.5 }}>
          Net worth = these four investment accounts only (excludes cash savings, a home, and debt). Nominal dollars.
          {' '}Net worth excludes home equity and subtracts the {fmtFull(HOUSING.homePrice * HOUSING.downPaymentPct / 100)} down payment in Jan {HOUSING.buyYM[0]}.
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
          Income: Harry's April raises follow an editable year-by-year table (<code>HARRY_RAISE_BY_YEAR</code>) plus a {HARRY_BONUS_PCT}% April bonus; Sydney's raises follow <code>SYDNEY_RAISE_BY_YEAR</code>. Housing: campus housing ($0) to Jun 2028; rent {fmtFull(HOUSING.rentStartMonthly)}/mo from Jul 2028, +{HOUSING.rentGrowthPct}% each July, through Dec {HOUSING.buyYM[0] - 1}; then a {fmtFull(HOUSING.homePrice)} home from Jan {HOUSING.buyYM[0]} ({HOUSING.downPaymentPct}% down, {HOUSING.mortgageYears}-yr at {HOUSING.mortgageRatePct}% = {fmtFull(mortgagePayment())}/mo P&I, plus {HOUSING.carryPctOfPricePerYear}%/yr of price for tax, insurance and maintenance, growing {HOUSING.carryGrowthPct}%/yr). The down payment ({fmtFull(HOUSING.homePrice * HOUSING.downPaymentPct / 100)}) is withdrawn from WROS at purchase.
        </Typography>

        {flatOverride && (
          <Alert severity="info" sx={{ mb: 1.5, fontSize: '0.8rem' }}>
            A flat return override is on (see the sliders below), so all three scenarios use the same rate and the lines overlap. Turn the override off to see the range.
          </Alert>
        )}

        {/* WROS contribution case */}
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
            Joint WROS monthly contribution through Jun 2028; after that, leftover cash after taxes, spending and contributions
          </Typography>
          <ToggleButtonGroup size="small" exclusive value={wrosCase} onChange={(_, v) => v && onWrosCase(v)}>
            <ToggleButton value="target" sx={{ textTransform: 'none', px: 1.25 }}>Target {fmtFull(PLAN_WROS_TARGET)}/mo</ToggleButton>
            <ToggleButton value="actual" disabled={!wrosActual} sx={{ textTransform: 'none', px: 1.25 }}>
              Actual avg {wrosActual ? `${fmtFull(wrosActual.monthly)}/mo` : 'n/a'}
            </ToggleButton>
            <ToggleButton value="stage" sx={{ textTransform: 'none', px: 1.25 }}>Stage math (leftover)</ToggleButton>
          </ToggleButtonGroup>
          {wrosActual && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              Actual avg = {wrosActual.label}.
            </Typography>
          )}
        </Box>

        {/* Per-account chart */}
        <ToggleButtonGroup size="small" exclusive value={account} onChange={(_, v) => v && setAccount(v)} sx={{ mb: 1 }}>
          {ACCOUNT_OPTIONS.map(o => <ToggleButton key={o.key} value={o.key} sx={{ textTransform: 'none', px: 1.25 }}>{o.label}</ToggleButton>)}
        </ToggleButtonGroup>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={chartData} margin={{ right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="year" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} interval={4} />
            <YAxis tickFormatter={fmtM} stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} width={56} />
            <RTooltip formatter={(v: any) => fmtFull(v)} contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine x={`${EIGHT_YEAR_MARK}`} stroke="rgba(255,255,255,0.35)" strokeDasharray="4 4" label={{ value: '8 yrs', fill: '#8b96a5', fontSize: 10, position: 'insideTopLeft' }} />
            {SCENARIOS.map(s => (
              <Line key={s} type="monotone" dataKey={s} name={SCENARIO_LABELS[s]} stroke={SCENARIO_COLORS[s]}
                strokeWidth={s === 'average' ? 2.5 : 1.5} dot={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>

        {/* Year-by-year table */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 2, mb: 0.75 }}>
          <Typography variant="caption" color="text.secondary">
            Each cell: <b>average</b> balance, with the <span style={{ color: SCENARIO_COLORS.pessimistic }}>pessimistic</span> – <span style={{ color: SCENARIO_COLORS.optimistic }}>optimistic</span> range underneath.
          </Typography>
          <FormControlLabel
            sx={{ m: 0 }}
            control={<Switch size="small" checked={showAllYears} onChange={(_, v) => onShowAllYears(v)} />}
            label={<Typography variant="caption" color="text.secondary">Show all years</Typography>}
          />
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Box sx={{ minWidth: 620 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: COLS, gap: 0.5, px: 1, py: 0.75, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              {['Year', '401(k)', 'Roth', 'HSA', 'WROS', 'Total'].map((h, i) => (
                <Typography key={h} variant="caption" color="text.secondary" fontWeight={700} sx={{ textAlign: i === 0 ? 'left' : 'right' }}>{h}</Typography>
              ))}
            </Box>
            {runs.average.series.map((p, i) => {
              const year = Number(p.year);
              if (!years.has(year)) return null;
              const highlight = year === EIGHT_YEAR_MARK;
              const chip = MILESTONE_LABELS[year] && MILESTONE_LABELS[year] !== p.year ? MILESTONE_LABELS[year] : undefined;
              return (
                <Box key={p.year} sx={{
                  display: 'grid', gridTemplateColumns: COLS, gap: 0.5, px: 1, py: 0.75, alignItems: 'center',
                  borderBottom: '1px solid rgba(255,255,255,0.04)',
                  bgcolor: highlight ? 'rgba(91,141,239,0.12)' : chip ? 'rgba(255,255,255,0.03)' : 'transparent',
                  borderLeft: highlight ? '3px solid #5B8DEF' : chip ? '3px solid rgba(255,255,255,0.2)' : '3px solid transparent',
                }}>
                  <Box>
                    <Typography variant="body2" fontWeight={highlight ? 800 : 600}>{p.year}</Typography>
                    {chip && <Chip size="small" label={chip} sx={{ height: 16, fontSize: '0.55rem', mt: 0.25, bgcolor: highlight ? 'rgba(91,141,239,0.25)' : 'rgba(255,255,255,0.08)' }} />}
                  </Box>
                  {(['k401', 'roth', 'hsa', 'wros', 'net'] as const).map(k => (
                    <Box key={k} sx={{ textAlign: 'right' }}>
                      <Typography variant="caption" fontWeight={k === 'net' || highlight ? 800 : 600} sx={{ display: 'block' }}>{fmtK(p[k])}</Typography>
                      <Typography variant="caption" sx={{ display: 'block', fontSize: '0.6rem', color: 'text.secondary' }}>
                        {fmtK(runs.pessimistic.series[i][k])}–{fmtK(runs.optimistic.series[i][k])}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Blended rates */}
        <Typography variant="subtitle2" sx={{ mt: 2.5 }}>Return assumptions by account</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
          Expected nominal annual returns blended from each account's holdings mix — planning assumptions, not forecasts (edit <code>src/lib/returnAssumptions.ts</code>). Joint WROS holds a constant {fmtFull(wrosCashSleeve)} cash sleeve (SPAXX{wrosCashSleeve === DEFAULT_WROS_CASH_SLEEVE ? ', default' : ', from live holdings'}); everything above it is invested.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 2fr) repeat(3, minmax(56px, 1fr))', gap: 0.5, px: 1, py: 0.5, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <Typography variant="caption" color="text.secondary" fontWeight={700}>Account</Typography>
          {SCENARIOS.map(s => <Typography key={s} variant="caption" fontWeight={700} sx={{ textAlign: 'right', color: SCENARIO_COLORS[s] }}>{SCENARIO_LABELS[s]}</Typography>)}
        </Box>
        {rateRows.map(r => (
          <Box key={r.key} sx={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 2fr) repeat(3, minmax(56px, 1fr))', gap: 0.5, px: 1, py: 0.5, borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
            <Typography variant="caption">{r.label}</Typography>
            {SCENARIOS.map(s => <Typography key={s} variant="caption" sx={{ textAlign: 'right' }}>{r.rates[s].toFixed(2)}%</Typography>)}
          </Box>
        ))}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Asset-class inputs (pess / avg / opt %): {(Object.keys(ASSET_RETURNS) as AssetClass[]).map(c => `${ASSET_CLASS_LABELS[c].split(' (')[0]} ${SCENARIOS.map(s => ASSET_RETURNS[c][s]).join(' / ')}`).join(' · ')}.
        </Typography>
      </CardContent>
    </Card>
  );
};

export default ScenarioProjection;
