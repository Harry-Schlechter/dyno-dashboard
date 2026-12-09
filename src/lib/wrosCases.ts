import { DEFAULT_WROS_CASH_SLEEVE } from './returnAssumptions';
import type { MonthContributions } from '../hooks/useContributions';
import type { FinancialAccount, InvestmentHolding } from '../hooks/useFinances';

export const PLAN_START_YM = '2026-09';

export interface WrosActual {
  monthly: number;
  months: number;
  label: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (v: number) => `$${Math.round(v).toLocaleString()}`;
const ymLabel = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

// Average monthly WROS deposit: total deposits from the first month with a
// WROS deposit through the current month INCLUSIVE, divided by the number of
// calendar months in that span (a month with no row inside the span counts as $0).
export function actualWrosAverage(byMonth: MonthContributions[], currentYM: string): WrosActual | null {
  const withData = byMonth.filter(m => m.wros > 0 && m.month >= PLAN_START_YM).map(m => m.month).sort();
  if (!withData.length || withData[0] > currentYM) return null;
  const wrosByYM = new Map(byMonth.map(m => [m.month, m.wros]));
  const yms: string[] = [];
  let [y, m] = withData[0].split('-').map(Number);
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > currentYM) break;
    yms.push(ym);
    if (++m > 12) { m = 1; y++; }
  }
  const total = yms.reduce((s, ym) => s + (wrosByYM.get(ym) ?? 0), 0);
  return {
    monthly: total / yms.length,
    months: yms.length,
    label: `${fmt(total)} total WROS deposits ÷ ${yms.length} month${yms.length === 1 ? '' : 's'} (${ymLabel(yms[0])}–${ymLabel(yms[yms.length - 1])}, current month included; a month in the span with no deposit counts as $0)`,
  };
}

// Starting WROS cash sleeve = SPAXX in the joint account's latest holdings snapshot;
// falls back to a constant when holdings aren't loaded for that account.
export function wrosCashSleeve(accounts: FinancialAccount[], holdings?: InvestmentHolding[]): number {
  const jointIds = new Set(accounts.filter(a => a.account_subtype === 'joint').map(a => a.id));
  const jointHoldings = (holdings ?? []).filter(h => jointIds.has(h.account_id));
  if (!jointHoldings.length) return DEFAULT_WROS_CASH_SLEEVE;
  const latest = jointHoldings.reduce((mx, h) => (h.snapshot_date > mx ? h.snapshot_date : mx), jointHoldings[0].snapshot_date);
  return jointHoldings
    .filter(h => h.snapshot_date === latest && h.ticker.toUpperCase() === 'SPAXX')
    .reduce((s, h) => s + (h.current_value || 0), 0);
}
