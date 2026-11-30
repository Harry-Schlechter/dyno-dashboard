import React, { useMemo } from 'react';
import { Card, CardContent, Typography, Box, Stack, Tooltip } from '@mui/material';
import { TrendingUp, TrendingDown, InfoOutlined } from '@mui/icons-material';
import { format, startOfMonth, endOfMonth, subMonths, startOfWeek } from 'date-fns';
import { useFinances, FinancialAccount, InvestmentHolding } from '../../hooks/useFinances';
import { useFinanceProjection } from '../../hooks/useFinanceProjection';
import { savedLastMonth, expectedMonthlyIncome, isRealSpend, filterTransactionsByRange, computeNetWorthBreakdown } from '../../lib/finance';
import { formatCurrency } from '../../lib/formatters';

import { etNow } from '../../lib/et';
const fmt = (d: Date) => format(d, 'yyyy-MM-dd');

const NetWorthWidget: React.FC = () => {
  const { netWorth, transactions, accounts, holdings, loading } = useFinances();
  const { projection } = useFinanceProjection();

  const current = netWorth[0] ?? null;

  const today = useMemo(() => etNow(), []);
  const startLastMonth = useMemo(() => fmt(startOfMonth(subMonths(today, 1))), [today]);
  const endLastMonth = useMemo(() => fmt(endOfMonth(subMonths(today, 1))), [today]);

  // Last-month cash flow = expected income - real spend (transactions-based, not NW snapshot)
  const lastMonthSaved = useMemo(
    () => transactions.length === 0 ? null : savedLastMonth(transactions, startLastMonth, endLastMonth),
    [transactions, startLastMonth, endLastMonth],
  );

  const monthlyIncome = expectedMonthlyIncome();
  const lastMonthPct = useMemo(() => {
    if (lastMonthSaved === null || monthlyIncome <= 0) return null;
    return (lastMonthSaved / monthlyIncome) * 100;
  }, [lastMonthSaved, monthlyIncome]);

  // This week's spend (absorbed from the old standalone WeekSpendWidget).
  const weekSpend = useMemo(() => {
    if (transactions.length === 0) return null;
    const weekStart = fmt(startOfWeek(today, { weekStartsOn: 1 }));
    const todayStr = fmt(today);
    const inWeek = filterTransactionsByRange(transactions, weekStart, todayStr).filter(isRealSpend);
    return { total: inWeek.reduce((s, t) => s + Math.abs(t.amount), 0), count: inWeek.length };
  }, [transactions, today]);

  return (
    <Card sx={{ '&:hover': { transform: 'none' }, height: '100%' }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.5 }}>Net Worth</Typography>
        {loading || !current ? (
          <Typography variant="h3" fontWeight={700} sx={{ mt: 1, color: 'text.secondary' }}>—</Typography>
        ) : (
          <>
            <Typography variant="h3" fontWeight={700} sx={{ mt: 0.5, color: '#5B8DEF' }}>
              {formatCurrency(current.net_worth)}
            </Typography>

            <BucketRow accounts={accounts} holdings={holdings} />

            <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <Stack spacing={1}>
                <ChangeRow
                  label="Saved last month"
                  delta={lastMonthSaved}
                  pct={lastMonthPct}
                  hint={`Income ${formatCurrency(monthlyIncome)} − real spend ${formatCurrency(monthlyIncome - (lastMonthSaved ?? 0))}`}
                />
                <ChangeRow
                  label="On pace this month"
                  delta={projection.projectedSavings}
                  pct={null}
                  hint="Expected income − projected spend at current burn rate"
                  isProjection
                />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="caption" color="text.secondary">Spent this week</Typography>
                  <Typography variant="caption" sx={{ fontWeight: 600 }}>
                    {weekSpend ? `${formatCurrency(weekSpend.total)} · ${weekSpend.count}tx` : '—'}
                  </Typography>
                </Box>
              </Stack>
            </Box>
          </>
        )}
      </CardContent>
    </Card>
  );
};

const BucketRow: React.FC<{ accounts: FinancialAccount[]; holdings: InvestmentHolding[] }> = ({ accounts, holdings }) => {
  const bd = useMemo(() => computeNetWorthBreakdown(accounts as any, holdings as any), [accounts, holdings]);
  const items = [
    { label: 'Retirement', value: bd.retirement, color: '#764ba2' },
    { label: 'Investing', value: bd.brokerage, color: '#5B8DEF' },
    { label: 'Cash', value: bd.cash, color: '#4CAF50' },
  ];
  return (
    <Stack direction="row" spacing={2} sx={{ mt: 1.5 }} flexWrap="wrap">
      {items.map(({ label, value, color }) => (
        <Box key={label}>
          <Typography variant="caption" color="text.secondary">{label}</Typography>
          <Typography variant="body2" fontWeight={600} sx={{ color }}>{formatCurrency(value)}</Typography>
        </Box>
      ))}
    </Stack>
  );
};

const ChangeRow: React.FC<{
  label: string;
  delta: number | null;
  pct: number | null;
  hint?: string;
  isProjection?: boolean;
}> = ({ label, delta, pct, hint, isProjection }) => {
  if (delta === null) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="caption" color="text.secondary">{label}</Typography>
        <Typography variant="caption" color="text.secondary">—</Typography>
      </Box>
    );
  }
  const positive = delta >= 0;
  const Icon = positive ? TrendingUp : TrendingDown;
  const color = positive ? '#4CAF50' : '#F44336';
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary">{label}</Typography>
        {hint && (
          <Tooltip title={hint}>
            <InfoOutlined sx={{ fontSize: 11, color: 'text.secondary' }} />
          </Tooltip>
        )}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Icon sx={{ fontSize: 14, color }} />
        <Typography variant="caption" sx={{ color, fontWeight: 600 }}>
          {delta >= 0 && '+'}{formatCurrency(delta)}
          {pct !== null && ` (${pct >= 0 ? '+' : ''}${pct.toFixed(0)}% saved)`}
        </Typography>
      </Box>
    </Box>
  );
};

export default NetWorthWidget;
