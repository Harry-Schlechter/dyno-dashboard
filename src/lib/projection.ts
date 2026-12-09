import { etNow } from './et';
import { irsLimits } from './irsLimits';
import { AccountReturns, DEFAULT_WROS_CASH_SLEEVE, Scenario, blendedReturns } from './returnAssumptions';
// Financial-future projection engine — a life-stage budget allocator.
//
// Returns are per-account blended assumptions (lib/returnAssumptions.ts) under a
// pessimistic / average / optimistic scenario. Nominal, pre-tax, no inflation
// adjustment, no withdrawals or purchases.
//
// Income is FIXED in code (Harry's raise schedule + Sydney's med-career arc).
// What the user tunes, per LIFE STAGE, is the allocation of net income:
// 401k (each), backdoor Roth (×2), HSA, spending — and WROS absorbs whatever is
// left. Everything compounds month-by-month from current balances, so changing
// any stage's allocations genuinely changes the projected balances at the
// milestones (2028 residency start / 2033 attending / 2034 8-year mark / 2035 home / decades).

// ── Life stages (Harry's mapped-out timeline) ────────────────────────────────
export const PROJECTION_END_YEAR = 2061;

export type StageKey = 'now' | 'residency' | 'attending';

export const STAGES: { key: StageKey; label: string; startYM: [number, number]; endYM: [number, number] }[] = [
  { key: 'now',        label: 'Now → residency',   startYM: [2026, 9], endYM: [2028, 5] },
  { key: 'residency',  label: 'Residency',         startYM: [2028, 6], endYM: [2033, 5] },
  { key: 'attending',  label: 'Attending',         startYM: [2033, 6], endYM: [PROJECTION_END_YEAR, 12] },
];

// Years shown in year tables unless "show all years" is on: every year through
// this one, then every 5th year (plus milestone years).
export const TABLE_DENSE_THROUGH = 2037;
export const MILESTONE_LABELS: Record<number, string> = {
  2028: 'Sydney starts residency',
  2030: 'Decade mark',
  2033: 'Sydney attending',
  2034: '8-year mark',
  2035: 'Home purchase (Jan)',
  2040: 'Decade mark',
  2050: 'Decade mark',
  2061: 'Harry age 60',
};
export function tableYears(firstYear: number, showAll: boolean): number[] {
  const out: number[] = [];
  for (let y = firstYear; y <= PROJECTION_END_YEAR; y++) {
    if (showAll || y <= TABLE_DENSE_THROUGH || y % 5 === 0 || y in MILESTONE_LABELS || y === PROJECTION_END_YEAR) out.push(y);
  }
  return out;
}

// Per-stage allocation choices. Each contribution is "max" (IRS limit for that
// year), a fixed monthly dollar amount (0 = off), or "pct" (amount = % of base
// salary, used for the employee 401k deferral).
export type Alloc = { mode: 'max' | 'amount' | 'pct'; amount: number };

export interface StageLevers {
  harry401k: Alloc;    // max = employee IRS limit; amount = $/mo
  sydney401k: Alloc;   // only applies once Sydney earns
  hsa: Alloc;          // employee portion; max = family/self limit minus employer HSA contribution
  roth1: Alloc;        // optional lever, default off
  roth2: Alloc;        // optional lever, default off
}

export interface ProjectionInputs {
  start401k: number;
  startRoth: number;
  startHSA: number;
  startWROS: number;
  // Global flat-return override (annual %). When set it replaces every
  // per-account rate (and drops the WROS cash sleeve), as the old single-rate model did.
  returnPct?: number | null;
  scenario?: Scenario;               // which per-account return set to use (default 'average')
  accountReturns?: AccountReturns;   // explicit per-account rates; defaults to blendedReturns(scenario)
  wrosCashSleeve?: number;           // WROS cash held constant at the cash rate (default $10k)
  // Fixed monthly WROS deposit used through WROS_CASE_THROUGH_YM instead of the
  // leftover-cash math. Omit/null to use the stage cash-flow math throughout.
  wrosMonthly?: number | null;
  spendNowMonthly?: number;          // today's baseline monthly spend, excluding housing (default SPEND_NOW_MONTHLY)
  spendInflationPct: number;         // steady annual spend growth from 2028 (default SPEND_GROWTH_PCT)
  attendingSpendStepUpPct?: number;  // one-time baseline bump when Sydney starts attending (default SPEND_ATTENDING_STEP_UP_PCT)
  stages: Record<StageKey, StageLevers>;
  // Optional anchor: start the projection FROM this month with the balances above,
  // instead of the current calendar month. Used to re-anchor the forward line off
  // the latest real snapshot. [year, month]; month is 1-12.
  anchorYM?: [number, number];
}

export interface Milestone {
  year: number; label: string;
  k401: number; roth: number; hsa: number; wros: number; netWorth: number;
}
export interface MonthPoint {
  ym: string;           // 'YYYY-MM'
  year: number; month: number;
  k401: number; roth: number; hsa: number; wros: number; net: number;
  // What went INTO each bucket this month (contribution, not balance).
  // 401k includes employee + Sydney + employer match.
  in401k: number; inRoth: number; inHsa: number; inWros: number;
  refund: number;       // one-time tax refund deposited into WROS this month (not in inWros)
  bonus: number;        // Harry's after-tax April bonus (already inside inWros)
  spend: number;        // total household spend this month (baseline + housing)
  housing: number;      // rent or mortgage+carry portion of spend
}
export interface ProjectionResult {
  milestones: Milestone[];
  series: Array<{ year: string; k401: number; roth: number; hsa: number; wros: number; net: number }>;
  monthly: MonthPoint[];  // every month from the anchor through end of 2061
  // per-year audit so the UI can warn if a stage's allocations exceed income
  warnings: string[];
}

// The fixed-WROS cases (plan target / actual average) govern the "now → residency"
// stage; from the residency move onward the leftover-cash math takes over.
// Joint WROS monthly target in the 2026-12-07 plan.
export const PLAN_WROS_TARGET = 4000;
export const WROS_CASE_THROUGH_YM: [number, number] = [2028, 6];

// Tax assumptions, all landing in joint WROS. The refund is a one-time lump sum
// (tax year 2026, deposited Apr 2027); the withholding adjustment is extra net
// pay each month that flows into the normal monthly cash flow (it ends when
// Sydney starts earning in Jun 2028).
export const TAX_BENEFITS = {
  refunds: [{ ym: [2027, 4] as [number, number], amount: 10_000 }],
  monthlyNetPayBoost: { amount: 800, fromYM: [2027, 1] as [number, number], throughYM: [2028, 5] as [number, number] },
};

// Spending path: today's baseline (excludes housing) grown at one steady
// lifestyle+inflation rate from 2028, plus a one-time step-up when Sydney starts
// attending. Housing is a separate line below.
export const SPEND_NOW_MONTHLY = 5_500;
export const SPEND_GROWTH_PCT = 4;
export const SPEND_ATTENDING_STEP_UP_PCT = 20;

export const HOUSING = {
  rentStartYM: [2028, 7] as [number, number],
  rentStartMonthly: 2_500,
  rentGrowthPct: 3.5,
  buyYM: [2035, 1] as [number, number],
  homePrice: 2_500_000,
  downPaymentPct: 20,
  mortgageRatePct: 6.5,
  mortgageYears: 30,
  carryPctOfPricePerYear: 1.75,
  carryGrowthPct: 3,
};

// Harry's April raise by year, in percent (nominal). The Apr 2027 raise is the
// stated $165k -> $183,750; 2030 and 2036 are promotion years.
export const HARRY_RAISE_BY_YEAR: Record<number, number> = {
  2028: 7, 2029: 6, 2030: 10, 2031: 6,
  2032: 5, 2033: 4, 2034: 4.5, 2035: 4, 2036: 8, 2037: 4, 2038: 5, 2039: 4, 2040: 4.5,
  2041: 4, 2042: 3.5, 2043: 4, 2044: 3.5, 2045: 4, 2046: 3.5, 2047: 4, 2048: 3.5, 2049: 4, 2050: 3.5,
  2051: 3, 2052: 3, 2053: 3.5, 2054: 3, 2055: 2.5, 2056: 3, 2057: 3, 2058: 3.5, 2059: 3, 2060: 2.5, 2061: 3,
};
// Sydney's June raise by year once she is an attending (percent, nominal).
export const SYDNEY_RAISE_BY_YEAR: Record<number, number> = {
  2034: 3.5, 2035: 3, 2036: 4, 2037: 3, 2038: 3.5, 2039: 3, 2040: 4, 2041: 3, 2042: 3.5, 2043: 3,
  2044: 4, 2045: 3, 2046: 3.5, 2047: 3, 2048: 4, 2049: 3, 2050: 3.5, 2051: 3, 2052: 3.5, 2053: 3,
  2054: 4, 2055: 3, 2056: 3.5, 2057: 3, 2058: 3.5, 2059: 3, 2060: 3.5, 2061: 3,
};
export const HARRY_BONUS_PCT = 10;

// ── Fixed income assumptions ─────────────────────────────────────────────────
export const HARRY_BASE_NOW = 165_000;
export const HARRY_BASE_APR2027 = 183_750;
export const HARRY_RAISE_DATE = { year: 2027, month: 4 };
export const SYDNEY_RESIDENCY_START_YM: [number, number] = [2028, 6];
export const SYDNEY_ATTENDING_START_YM: [number, number] = [2033, 6];
export const SYDNEY_RESIDENCY_SALARY = 75_000;
export const SYDNEY_ATTENDING_SALARY = 275_000;

const MOVE_TO_PA_YEAR = 2028;
const MARRIAGE_YEAR = 2028;

// Employer 401k match: 50% of the employee deferral, up to 6% of base (3% of base max).
export const EMPLOYER_MATCH_RATE = 0.5;
export const MATCH_CAP_PCT_OF_BASE = 0.06;
// Employer HSA contribution, per year, on top of the employee portion.
export const HSA_EMPLOYER_ANNUAL = 825;

const ymIdx = (y: number, m: number) => y * 12 + (m - 1);

const cumulative = (first: number, last: number, start: number, table: Record<number, number>): Record<number, number> => {
  const out: Record<number, number> = {};
  let v = start;
  for (let y = first; y <= last; y++) { v *= 1 + (table[y] ?? 0) / 100; out[y] = v; }
  return out;
};
const HARRY_BASE_AFTER_APRIL = cumulative(2028, 2061, HARRY_BASE_APR2027, HARRY_RAISE_BY_YEAR);

// Raises land every April: $165k until Mar 2027, $183,750 from Apr 2027, then HARRY_RAISE_BY_YEAR.
export function harryBase(year: number, month: number): number {
  if (ymIdx(year, month) < ymIdx(HARRY_RAISE_DATE.year, HARRY_RAISE_DATE.month)) return HARRY_BASE_NOW;
  const raiseYear = month >= HARRY_RAISE_DATE.month ? year : year - 1;
  if (raiseYear <= HARRY_RAISE_DATE.year) return HARRY_BASE_APR2027;
  return HARRY_BASE_AFTER_APRIL[Math.min(raiseYear, 2061)] ?? HARRY_BASE_APR2027;
}
// Bonus is paid each April: 10% of the base in effect before that April's raise.
export function harryBonusGross(year: number, month: number): number {
  if (month !== 4 || year < 2027) return 0;
  return HARRY_BONUS_PCT / 100 * harryBase(year, 3);
}
const SYDNEY_ATTENDING_AFTER_JUNE = cumulative(2034, 2061, SYDNEY_ATTENDING_SALARY, SYDNEY_RAISE_BY_YEAR);
// $0 before Jun 2028; flat residency salary Jun 2028–May 2033; attending salary
// from Jun 2033, raised every June per SYDNEY_RAISE_BY_YEAR.
export function sydneyBase(year: number, month: number): number {
  const i = ymIdx(year, month);
  if (i < ymIdx(...SYDNEY_RESIDENCY_START_YM)) return 0;
  if (i < ymIdx(...SYDNEY_ATTENDING_START_YM)) return SYDNEY_RESIDENCY_SALARY;
  const raiseYear = month >= SYDNEY_ATTENDING_START_YM[1] ? year : year - 1;
  if (raiseYear < 2034) return SYDNEY_ATTENDING_SALARY;
  return SYDNEY_ATTENDING_AFTER_JUNE[Math.min(raiseYear, 2061)];
}
// The $120k-$250k band is calibrated to Harry's real paycheck: $165k base minus
// $825/mo 401k and $306.25/mo HSA leaves $12,618.75/mo taxable, and net pay is
// $8,685.02/mo, so effective rate = 1 - 8685.02 / 12618.75 = 31.2%.
function effectiveTaxRate(householdGross: number, year: number): number {
  let r = householdGross < 120_000 ? 0.24 : householdGross < 250_000 ? 0.312 : householdGross < 450_000 ? 0.33 : 0.37;
  if (year >= MOVE_TO_PA_YEAR) r -= 0.02; // PA flat ~3% vs NY graduated
  return r;
}
function stageForYM(year: number, month: number): StageKey {
  for (const s of STAGES) {
    const [sy, sm] = s.startYM, [ey, em] = s.endYM;
    const afterStart = year > sy || (year === sy && month >= sm);
    const beforeEnd = year < ey || (year === ey && month <= em);
    if (afterStart && beforeEnd) return s.key;
  }
  return 'attending';
}

const refundFor = (y: number, m: number) =>
  TAX_BENEFITS.refunds.filter(r => r.ym[0] === y && r.ym[1] === m).reduce((sum, r) => sum + r.amount, 0);
const netPayBoostFor = (y: number, m: number) => {
  const b = TAX_BENEFITS.monthlyNetPayBoost, i = ymIdx(y, m);
  return i >= ymIdx(...b.fromYM) && i <= ymIdx(...b.throughYM) ? b.amount : 0;
};

export function mortgagePayment(): number {
  const h = HOUSING;
  const loan = h.homePrice * (1 - h.downPaymentPct / 100);
  const r = h.mortgageRatePct / 100 / 12, n = h.mortgageYears * 12;
  return r === 0 ? loan / n : loan * r / (1 - Math.pow(1 + r, -n));
}

export function monthlyHousing(y: number, m: number): { rent: number; mortgage: number; carry: number; total: number } {
  const h = HOUSING, i = ymIdx(y, m);
  let rent = 0, mortgage = 0, carry = 0;
  if (i >= ymIdx(...h.buyYM)) {
    mortgage = mortgagePayment();
    carry = h.homePrice * h.carryPctOfPricePerYear / 100 / 12 * Math.pow(1 + h.carryGrowthPct / 100, y - h.buyYM[0]);
  } else if (i >= ymIdx(...h.rentStartYM)) {
    rent = h.rentStartMonthly * Math.pow(1 + h.rentGrowthPct / 100, Math.floor((i - ymIdx(...h.rentStartYM)) / 12));
  }
  return { rent, mortgage, carry, total: rent + mortgage + carry };
}

export function monthlyBaselineSpend(y: number, m: number, spendNow: number, growthPct: number, stepUpPct: number): number {
  const growth = spendNow * Math.pow(1 + growthPct / 100, Math.max(0, y - 2028));
  const stepUp = ymIdx(y, m) >= ymIdx(...SYDNEY_ATTENDING_START_YM) ? 1 + stepUpPct / 100 : 1;
  return growth * stepUp;
}

export function monthlySpend(y: number, m: number, spendNow: number, growthPct: number, stepUpPct: number): number {
  return monthlyBaselineSpend(y, m, spendNow, growthPct, stepUpPct) + monthlyHousing(y, m).total;
}

// Resolve a "max"/"amount" allocation to a MONTHLY dollar figure.
function monthlyAlloc(a: Alloc, maxAnnual: number, baseAnnual = 0): number {
  if (a.mode === 'max') return maxAnnual / 12;
  if (a.mode === 'pct') return (baseAnnual * Math.max(0, a.amount) / 100) / 12;
  return Math.max(0, a.amount);
}

export function runProjection(inp: ProjectionInputs): ProjectionResult {
  const now = etNow();
  const startYear = inp.anchorYM ? inp.anchorYM[0] : now.getFullYear();
  const startMonth = inp.anchorYM ? inp.anchorYM[1] : now.getMonth() + 1;
  const endYear = PROJECTION_END_YEAR;

  const flat = inp.returnPct != null;
  const rates: AccountReturns = flat
    ? { k401: inp.returnPct!, roth: inp.returnPct!, hsa: inp.returnPct!, wros: inp.returnPct!, cash: inp.returnPct! }
    : inp.accountReturns ?? blendedReturns(inp.scenario ?? 'average');
  const mRate = (pct: number) => Math.pow(1 + pct / 100, 1 / 12) - 1;
  const m401 = mRate(rates.k401), mRoth = mRate(rates.roth), mHsa = mRate(rates.hsa);
  const mWros = mRate(rates.wros), mCash = mRate(rates.cash);

  let k401 = inp.start401k, roth = inp.startRoth, hsa = inp.startHSA;
  // WROS = a constant cash sleeve + an invested balance. Sleeve interest and
  // deposits above the sleeve target are invested; a short sleeve fills first.
  const sleeveTarget = flat ? 0 : Math.max(0, inp.wrosCashSleeve ?? DEFAULT_WROS_CASH_SLEEVE);
  let wrosCash = Math.min(sleeveTarget, Math.max(0, inp.startWROS));
  let wrosInv = inp.startWROS - wrosCash;
  let wros = inp.startWROS;
  const series: ProjectionResult['series'] = [];
  const monthly: MonthPoint[] = [];
  const milestones: Milestone[] = [];
  const warnings: string[] = [];
  const mYears = MILESTONE_LABELS;
  const shortfallYears = new Set<number>();

  for (let y = startYear; y <= endYear; y++) {
    const lim = irsLimits(y);
    for (let m = (y === startYear ? startMonth : 1); m <= 12; m++) {
      const stage = inp.stages[stageForYM(y, m)];
      const hGross = harryBase(y, m), sGross = sydneyBase(y, m);
      const household = hGross + sGross;

      // Contributions (monthly). 401k employee portion is capped at the IRS max.
      const h401 = Math.min(monthlyAlloc(stage.harry401k, lim.k401, hGross), lim.k401 / 12);
      const s401 = sGross > 0 ? Math.min(monthlyAlloc(stage.sydney401k, lim.k401, sGross), lim.k401 / 12) : 0;
      // Harry's match is capped at 6% of base; Sydney's keeps the flat 50% assumption.
      const match = EMPLOYER_MATCH_RATE * Math.min(h401, MATCH_CAP_PCT_OF_BASE * hGross / 12)
        + EMPLOYER_MATCH_RATE * s401;
      // HSA limit counts employer dollars, so the employee portion is capped at limit - employer.
      const hsaLimit = y >= MARRIAGE_YEAR ? lim.hsaFamily : lim.hsaSelf;
      const hsaEmployerM = HSA_EMPLOYER_ANNUAL / 12;
      const hsaSelfMax = Math.max(0, hsaLimit - HSA_EMPLOYER_ANNUAL);
      const hsaM = Math.min(monthlyAlloc(stage.hsa, hsaSelfMax, hGross), hsaSelfMax / 12);
      const roth1M = Math.min(monthlyAlloc(stage.roth1, lim.roth), lim.roth / 12);
      const roth2M = Math.min(monthlyAlloc(stage.roth2, lim.roth), lim.roth / 12);

      const housing = monthlyHousing(y, m).total;
      const spend = monthlyBaselineSpend(y, m, inp.spendNowMonthly ?? SPEND_NOW_MONTHLY, inp.spendInflationPct, inp.attendingSpendStepUpPct ?? SPEND_ATTENDING_STEP_UP_PCT) + housing;
      const boost = netPayBoostFor(y, m);

      // Cash math: 401k employee + HSA are pre-tax; Roth + spending come from
      // post-tax net; WROS gets whatever's left of net.
      const preTax = h401 + s401 + hsaM;
      const taxable = Math.max(0, household / 12 - preTax);
      const bonus = harryBonusGross(y, m) * (1 - effectiveTaxRate(household, y));
      const net = taxable * (1 - effectiveTaxRate(household, y)) + boost + bonus;
      const stageWros = net - spend - roth1M - roth2M;
      const fixedWros = inp.wrosMonthly != null
        && (y < WROS_CASE_THROUGH_YM[0] || (y === WROS_CASE_THROUGH_YM[0] && m <= WROS_CASE_THROUGH_YM[1]));
      const wrosContrib = fixedWros ? inp.wrosMonthly! + boost + bonus : stageWros;
      if (!fixedWros && wrosContrib < 0) shortfallYears.add(y);

      k401 = k401 * (1 + m401) + h401 + s401 + match;
      hsa = hsa * (1 + mHsa) + hsaM + hsaEmployerM;
      roth = roth * (1 + mRoth) + roth1M + roth2M;
      const refund = refundFor(y, m);
      let wrosAdd = Math.max(0, wrosContrib) + refund + wrosCash * mCash;
      const topUp = Math.max(0, Math.min(wrosAdd, sleeveTarget - wrosCash));
      wrosCash += topUp; wrosAdd -= topUp;
      wrosInv = wrosInv * (1 + mWros) + wrosAdd;
      wros = wrosCash + wrosInv;

      // Down payment: deduct from invested WROS in the purchase month
      if (y === HOUSING.buyYM[0] && m === HOUSING.buyYM[1]) {
        const downPayment = HOUSING.homePrice * HOUSING.downPaymentPct / 100;
        const fromInv = Math.min(wrosInv, downPayment);
        const remainder = downPayment - fromInv;
        wrosInv -= fromInv;
        wrosCash = Math.max(0, wrosCash - remainder);
        wros = wrosCash + wrosInv;
      }

      monthly.push({
        ym: `${y}-${String(m).padStart(2, '0')}`, year: y, month: m,
        k401, roth, hsa, wros, net: k401 + roth + hsa + wros,
        in401k: h401 + s401 + match, inRoth: roth1M + roth2M, inHsa: hsaM + hsaEmployerM, inWros: Math.max(0, wrosContrib), refund, bonus, spend, housing,
      });

      if (m === 12) {
        series.push({ year: `${y}`, k401, roth, hsa, wros, net: k401 + roth + hsa + wros });
        if (mYears[y]) milestones.push({ year: y, label: mYears[y], k401, roth, hsa, wros, netWorth: k401 + roth + hsa + wros });
      }
    }
  }
  if (shortfallYears.size) {
    const ys = [...shortfallYears].sort((a, b) => a - b);
    warnings.push(`Allocations + spending exceed net income in ${ys.length > 6 ? `${ys.length} years (${ys[0]}-${ys[ys.length - 1]})` : ys.join(', ')} - the WROS deposit is clamped at $0 in those months (no withdrawals are modeled).`);
  }
  return { milestones, series, monthly, warnings };
}

// Defaults mirror the 2026-12-07 plan: 401k 6% of base (+3% match), HSA $4,500
// total in 2027 ($3,675 employee + $825 employer), no Roth; spending comes from the single path above.
export function defaultStages(): Record<StageKey, StageLevers> {
  const maxA = (): Alloc => ({ mode: 'max', amount: 0 });
  const off = (): Alloc => ({ mode: 'amount', amount: 0 });
  const pct6 = (): Alloc => ({ mode: 'pct', amount: 6 });
  const hsaPlan = (): Alloc => ({ mode: 'amount', amount: (4500 - HSA_EMPLOYER_ANNUAL) / 12 });
  return {
    now:        { harry401k: pct6(), sydney401k: off(),  hsa: hsaPlan(), roth1: off(), roth2: off() },
    residency:  { harry401k: pct6(), sydney401k: maxA(), hsa: maxA(),    roth1: off(), roth2: off() },
    attending:  { harry401k: pct6(), sydney401k: maxA(), hsa: maxA(),    roth1: off(), roth2: off() },
  };
}

// returnPct null = use the per-account blended rates (returnAssumptions.ts).
// The old single flat rate was 7%; it's the starting point if the user overrides.
export const LEGACY_FLAT_RETURN_PCT = 7;
export const DEFAULT_GLOBALS: { returnPct: number | null; spendInflationPct: number } = { returnPct: null, spendInflationPct: SPEND_GROWTH_PCT };
