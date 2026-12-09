// Expected nominal annual returns by asset class and by account.
// These are ASSUMPTIONS for planning, not forecasts: nominal, pre-tax, before
// inflation. Edit the tables below to change the model; every blended account
// rate is derived from them.

export type Scenario = 'pessimistic' | 'average' | 'optimistic';
export const SCENARIOS: Scenario[] = ['pessimistic', 'average', 'optimistic'];
export const SCENARIO_LABELS: Record<Scenario, string> = {
  pessimistic: 'Pessimistic', average: 'Average', optimistic: 'Optimistic',
};

export type AssetClass = 'usLarge' | 'usSmallValue' | 'intlDeveloped' | 'emerging' | 'nasdaq' | 'cash';

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  usLarge: 'US large (VOO / FXAIX / FSKAX)',
  usSmallValue: 'US small value / small-mid (AVUV, VSMAX, VEXAX)',
  intlDeveloped: 'Intl developed (AVDV, FSPSX)',
  emerging: 'Emerging (AVEM, FPADX)',
  nasdaq: 'Nasdaq / tech (QQQM, QQQ)',
  cash: 'Cash / money market (SPAXX)',
};

// Annual % return per scenario.
export const ASSET_RETURNS: Record<AssetClass, Record<Scenario, number>> = {
  usLarge:       { pessimistic: 5,   average: 7.5, optimistic: 10 },
  usSmallValue:  { pessimistic: 5,   average: 8.5, optimistic: 11.5 },
  intlDeveloped: { pessimistic: 4,   average: 7,   optimistic: 10 },
  emerging:      { pessimistic: 3.5, average: 8,   optimistic: 11 },
  nasdaq:        { pessimistic: 4,   average: 9,   optimistic: 12 },
  cash:          { pessimistic: 3,   average: 4,   optimistic: 4.5 },
};

export type ReturnAccount = 'k401' | 'roth' | 'hsa' | 'wros';
export type Mix = Partial<Record<AssetClass, number>>; // weights sum to 1

// Allocation of each account's INVESTED money.
export const ACCOUNT_MIXES: Record<ReturnAccount, { label: string; mix: Mix }> = {
  hsa:  { label: 'HSA (Schwab brokerage portion)', mix: { usSmallValue: 0.4, intlDeveloped: 0.2, emerging: 0.2, usLarge: 0.2 } },
  k401: { label: '401(k)', mix: { usLarge: 0.4, usSmallValue: 0.45, intlDeveloped: 0.1, emerging: 0.05 } },
  roth: { label: 'Roth IRA', mix: { usLarge: 0.7, nasdaq: 0.2, intlDeveloped: 0.1 } },
  wros: { label: 'Joint WROS (invested)', mix: { usLarge: 0.7, nasdaq: 0.3 } },
};

// Joint WROS also holds a cash sleeve that earns the cash rate and is held
// constant; everything above it is invested at the WROS mix.
export const DEFAULT_WROS_CASH_SLEEVE = 10_000;

export interface AccountReturns {
  k401: number; roth: number; hsa: number;
  wros: number;   // invested portion of WROS
  cash: number;   // WROS cash sleeve
}

const blend = (mix: Mix, s: Scenario): number =>
  (Object.entries(mix) as [AssetClass, number][]).reduce((sum, [cls, w]) => sum + w * ASSET_RETURNS[cls][s], 0);

export function blendedReturns(s: Scenario): AccountReturns {
  return {
    k401: blend(ACCOUNT_MIXES.k401.mix, s),
    roth: blend(ACCOUNT_MIXES.roth.mix, s),
    hsa: blend(ACCOUNT_MIXES.hsa.mix, s),
    wros: blend(ACCOUNT_MIXES.wros.mix, s),
    cash: ASSET_RETURNS.cash[s],
  };
}

// Rows for the "blended rates" table in the UI.
export function blendedRateRows(): { key: string; label: string; rates: Record<Scenario, number> }[] {
  const by = Object.fromEntries(SCENARIOS.map(s => [s, blendedReturns(s)])) as Record<Scenario, AccountReturns>;
  const row = (key: keyof AccountReturns, label: string) => ({
    key, label, rates: Object.fromEntries(SCENARIOS.map(s => [s, by[s][key]])) as Record<Scenario, number>,
  });
  return [
    row('k401', ACCOUNT_MIXES.k401.label),
    row('roth', ACCOUNT_MIXES.roth.label),
    row('hsa', ACCOUNT_MIXES.hsa.label),
    row('wros', ACCOUNT_MIXES.wros.label),
    row('cash', 'Joint WROS cash sleeve (SPAXX)'),
  ];
}
