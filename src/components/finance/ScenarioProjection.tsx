import React, { useMemo, useState } from 'react';
import {
  Box, Card, CardContent, Typography, ToggleButton, ToggleButtonGroup, Chip, Alert,
} from '@mui/material';
import {
  LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine,
} from 'recharts';
import { ProjectionResult, PLAN_WROS_TARGET } from '../../lib/projection';
import {
  SCENARIOS, SCENARIO_LABELS, Scenario, blendedRateRows, ASSET_RETURNS, ASSET_CLASS_LABELS, AssetClass, DEFAULT_WROS_CASH_SLEEVE,
} from '../../lib/returnAssumptions';
import { WrosActual } from '../../lib/wrosCases';

const fmtK = (v: number) => `$${Math.round(v / 1000).toLocaleString()}k`;
const fmtFull = (v: number) => `$${Math.round(v).toLocaleString()}`;

export type WrosCase = 'target' | 'actual' | 'stage';

const SCENARIO_COLORS: Record<Scenario, string> = { pessimistic: '#EF7B6E', average: '#5B8DEF', optimistic: '#4CAF50' };
const ACCOUNT_OPTIONS = [
  { key: 'net', label: 'Total' }, { key: 'k401', label: '401(k)' }, { key: 'roth', label: 'Roth' },
  { key: 'hsa', label: 'HSA' }, { key: 'wros', label: 'WROS' },
] as const;
type AccountKey = typeof ACCOUNT_OPTIONS[number]['key'];

const EIGHT_YEAR_MARK = 2034;
const MILESTONE_CHIPS: Record<number, string> = { 2032: 'end of residency', 2034: '8 yrs out · house', 2036: '2 yrs attending' };

const COLS = 'minmax(64px, 0.8fr) repeat(5, minmax(72px, 1fr))';

interface Props {
  runs: Record<Scenario, ProjectionResult>;
  wrosCase: WrosCase;
  onWrosCase: (c: WrosCase) => void;
  wrosActual: WrosActual | null;
  wrosCashSleeve: number;
  flatOverride: boolean;
}

const ScenarioProjection: React.FC<Props> = ({ runs, wrosCase, onWrosCase, wrosActual, wrosCashSleeve, flatOverride }) => {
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

  return (
    <Card sx={{ mb: 2, '&:hover': { transform: 'none' } }}>
      <CardContent>
        <Typography variant="subtitle2">Where we'll be — pessimistic / average / optimistic returns</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
          Year-end balances from now through 2037, using the allocations below (defaults = the plan). Nominal dollars, pre-tax, no inflation adjustment; no withdrawals or house purchase are modeled, so the 2034 row is simply the balance if nothing were spent.
        </Typography>

        {flatOverride && (
          <Alert severity="info" sx={{ mb: 1.5, fontSize: '0.8rem' }}>
            A flat return override is on (see the sliders below), so all three scenarios use the same rate and the lines overlap. Turn the override off to see the range.
          </Alert>
        )}

        {/* WROS contribution case */}
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
            Joint WROS monthly contribution, through the end of "Now → residency" (Jun 2028); later stages use leftover cash after taxes, spending and contributions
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
              Actual = {wrosActual.label}.
            </Typography>
          )}
        </Box>

        {/* Chart */}
        <ToggleButtonGroup size="small" exclusive value={account} onChange={(_, v) => v && setAccount(v)} sx={{ mb: 1 }}>
          {ACCOUNT_OPTIONS.map(o => <ToggleButton key={o.key} value={o.key} sx={{ textTransform: 'none', px: 1.25 }}>{o.label}</ToggleButton>)}
        </ToggleButtonGroup>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="year" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} />
            <YAxis tickFormatter={fmtK} stroke="rgba(255,255,255,0.12)" tick={{ fill: '#8b96a5', fontSize: 11 }} />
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
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, mb: 0.75 }}>
          Each cell: <b>average</b> balance, with the <span style={{ color: SCENARIO_COLORS.pessimistic }}>pessimistic</span> – <span style={{ color: SCENARIO_COLORS.optimistic }}>optimistic</span> range underneath.
        </Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Box sx={{ minWidth: 520 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: COLS, gap: 0.5, px: 1, py: 0.75, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              {['Year', '401(k)', 'Roth', 'HSA', 'WROS', 'Total'].map((h, i) => (
                <Typography key={h} variant="caption" color="text.secondary" fontWeight={700} sx={{ textAlign: i === 0 ? 'left' : 'right' }}>{h}</Typography>
              ))}
            </Box>
            {runs.average.series.map((p, i) => {
              const year = Number(p.year);
              const highlight = year === EIGHT_YEAR_MARK;
              const chip = MILESTONE_CHIPS[year];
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
