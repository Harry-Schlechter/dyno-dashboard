import { describe, test, expect } from '@jest/globals';
import {
  runProjection, defaultStages, LEGACY_FLAT_RETURN_PCT, STAGES, TAX_BENEFITS, monthlySpend, monthlyHousing, mortgagePayment, HOUSING, SPEND_NOW_MONTHLY, SPEND_GROWTH_PCT, SPEND_ATTENDING_STEP_UP_PCT,
  HARRY_RAISE_BY_YEAR, SYDNEY_RAISE_BY_YEAR, harryBonusGross, PROJECTION_END_YEAR, MILESTONE_LABELS, tableYears,
  harryBase, sydneyBase,
} from './projection';
import { actualWrosAverage } from './wrosCases';
import type { MonthContributions } from '../hooks/useContributions';
import { SCENARIOS, blendedReturns, blendedRateRows } from './returnAssumptions';

const start = { start401k: 25625.34, startRoth: 7047.03, startHSA: 3928.67, startWROS: 46356.46, anchorYM: [2026, 12] as [number, number] };
const base = { ...start, spendInflationPct: SPEND_GROWTH_PCT, stages: defaultStages() };
const at = (r: ReturnType<typeof runProjection>, y: number) => r.series.find(p => p.year === `${y}`)!;

describe('scenario projection replay', () => {
  const runs = Object.fromEntries(SCENARIOS.map(s => [s, runProjection({ ...base, scenario: s })])) as Record<string, ReturnType<typeof runProjection>>;

  test('pessimistic < average < optimistic for every account and the total', () => {
    for (const y of [2030, 2034, 2040, 2061]) {
      for (const k of ['k401', 'roth', 'hsa', 'wros', 'net'] as const) {
        expect(at(runs.pessimistic, y)[k]).toBeLessThan(at(runs.average, y)[k]);
        expect(at(runs.average, y)[k]).toBeLessThan(at(runs.optimistic, y)[k]);
      }
    }
  });

  test('blended rates are ordered and match the hand calculation', () => {
    for (const row of blendedRateRows()) {
      expect(row.rates.pessimistic).toBeLessThan(row.rates.average);
      expect(row.rates.average).toBeLessThan(row.rates.optimistic);
    }
    const avg = blendedReturns('average');
    expect(avg.k401).toBeCloseTo(7.925, 6);
    expect(avg.roth).toBeCloseTo(7.75, 6);
    expect(avg.hsa).toBeCloseTo(7.9, 6);
    expect(avg.wros).toBeCloseTo(7.95, 6);
  });

  test('flat returnPct override replaces every per-account rate', () => {
    const flatA = runProjection({ ...base, returnPct: LEGACY_FLAT_RETURN_PCT, scenario: 'optimistic' });
    const flatB = runProjection({ ...base, returnPct: LEGACY_FLAT_RETURN_PCT, scenario: 'pessimistic' });
    expect(at(flatA, 2034).net).toBeCloseTo(at(flatB, 2034).net, 6);
  });

  test('fixed WROS monthly deposits apply only through the end of the now stage', () => {
    const hi = runProjection({ ...base, scenario: 'average', wrosMonthly: 4000 });
    const lo = runProjection({ ...base, scenario: 'average', wrosMonthly: 1000 });
    expect(at(hi, 2034).wros).toBeGreaterThan(at(lo, 2034).wros);
    const m = (r: typeof hi, ym: string) => r.monthly.find(p => p.ym === ym)!;
    expect(m(hi, '2027-06').inWros).toBe(4800);
    expect(m(hi, '2026-12').inWros).toBe(4000);
    expect(m(hi, '2028-08').inWros).toBe(m(lo, '2028-08').inWros);
  });

  test('prints replay table', () => {
    const lines = SCENARIOS.flatMap(s => [2030, 2034, 2040, 2050, 2061].map(y => {
      const p = at(runs[s], y);
      return `${s.padEnd(11)} ${y} 401k ${Math.round(p.k401)} roth ${Math.round(p.roth)} hsa ${Math.round(p.hsa)} wros ${Math.round(p.wros)} total ${Math.round(p.net)}`;
    }));
    console.log(lines.join('\n'));
  });

  test('timeline has no fellowship stage; Sydney earns $0 until Jun 2028, residency flat, attending from Jun 2033', () => {
    expect(STAGES.map(s => s.key)).toEqual(['now', 'residency', 'attending']);
    expect(JSON.stringify(Object.keys(defaultStages()))).not.toMatch(/fellowship/i);
    expect(sydneyBase(2028, 5)).toBe(0);
    expect(sydneyBase(2028, 6)).toBe(75_000);
    expect(sydneyBase(2033, 5)).toBe(75_000);
    expect(sydneyBase(2033, 6)).toBe(275_000);
    expect(sydneyBase(2034, 5)).toBe(275_000);
    expect(sydneyBase(2034, 6)).toBeCloseTo(275_000 * 1.035, 6);
    expect(MILESTONE_LABELS[2028]).toBe('Sydney starts residency');
    expect(MILESTONE_LABELS[2033]).toBe('Sydney attending');
    expect(MILESTONE_LABELS[2034]).toBe('8-year mark');
    const r = runs.average;
    const m = (ym: string) => r.monthly.find(p => p.ym === ym)!;
    expect(m('2028-06').in401k).toBeGreaterThan(m('2028-05').in401k + 1000);
    expect(r.milestones.map(x => x.year)).toEqual([2028, 2030, 2033, 2034, 2035, 2040, 2050, 2061]);
  });

  test('Harry: $165k, $183,750 from Apr 2027, then HARRY_RAISE_BY_YEAR applied each April', () => {
    expect(harryBase(2027, 3)).toBe(165_000);
    expect(harryBase(2027, 4)).toBe(183_750);
    expect(harryBase(2028, 3)).toBe(183_750);
    expect(harryBase(2028, 4)).toBeCloseTo(183_750 * 1.07, 6);
    expect(harryBase(2029, 3)).toBeCloseTo(183_750 * 1.07, 6);
    expect(harryBase(2029, 4)).toBeCloseTo(183_750 * 1.07 * 1.06, 6);
    expect(harryBase(2030, 4) / harryBase(2030, 3)).toBeCloseTo(1.10, 6);
    expect(harryBase(2036, 4) / harryBase(2036, 3)).toBeCloseTo(1.08, 6);
    expect(harryBase(2061, 12)).toBeCloseTo(harryBase(2061, 4), 6);
    const pcts = Object.values(HARRY_RAISE_BY_YEAR);
    expect(new Set(pcts).size).toBeGreaterThan(5);
    expect(Math.max(...Object.entries(HARRY_RAISE_BY_YEAR).filter(([y]) => +y >= 2051).map(([, v]) => v))).toBeLessThanOrEqual(3.5);
    for (let y = 2028; y <= 2061; y++) expect(HARRY_RAISE_BY_YEAR[y]).toBeGreaterThan(0);
  });

  test('Sydney attending raises follow SYDNEY_RAISE_BY_YEAR each June from 2034', () => {
    expect(sydneyBase(2034, 5)).toBe(275_000);
    expect(sydneyBase(2034, 6)).toBeCloseTo(275_000 * 1.035, 6);
    expect(sydneyBase(2035, 5)).toBeCloseTo(275_000 * 1.035, 6);
    expect(sydneyBase(2035, 6)).toBeCloseTo(275_000 * 1.035 * 1.03, 6);
    for (let y = 2034; y <= 2061; y++) expect(SYDNEY_RAISE_BY_YEAR[y]).toBeGreaterThanOrEqual(3);
  });

  test('Harry bonus: 10% of the base in effect before the April raise, paid each April, net of the flat tax rate', () => {
    expect(harryBonusGross(2027, 4)).toBeCloseTo(16_500, 6);
    expect(harryBonusGross(2028, 4)).toBeCloseTo(18_375, 6);
    expect(harryBonusGross(2029, 4)).toBeCloseTo(0.1 * 183_750 * 1.07, 6);
    expect(harryBonusGross(2027, 5)).toBe(0);
    const months = runs.average.monthly.filter(p => p.bonus > 0).map(p => p.ym.slice(5));
    expect(new Set(months)).toEqual(new Set(['04']));
    const b2027 = runs.average.monthly.find(p => p.ym === '2027-04')!.bonus;
    expect(b2027).toBeGreaterThan(10_000);
    expect(b2027).toBeLessThan(16_500);
  });

  test('tax refund lands in WROS in exactly Apr 2027 and nowhere else', () => {
    const refundMonths = runs.average.monthly.filter(p => p.refund > 0).map(p => `${p.ym}:${p.refund}`);
    expect(refundMonths).toEqual(['2027-04:10000']);
    const saved = TAX_BENEFITS.refunds.splice(0, TAX_BENEFITS.refunds.length);
    try {
      const without = runProjection({ ...base, scenario: 'average' });
      const mm = (res: typeof without, ym: string) => res.monthly.find(p => p.ym === ym)!;
      expect(mm(runs.average, '2027-03').wros).toBeCloseTo(mm(without, '2027-03').wros, 6);
      expect(mm(runs.average, '2027-04').wros - mm(without, '2027-04').wros).toBeCloseTo(10_000, 4);
      expect(mm(runs.average, '2028-04').wros).toBeGreaterThan(mm(without, '2028-04').wros + 10_000);
    } finally { TAX_BENEFITS.refunds.push(...saved); }
  });

  test('withholding boost: +$800/mo of take-home Jan 2027 through May 2028 only, flowing into WROS', () => {
    const stageCase = (amount: number) => {
      const b = TAX_BENEFITS.monthlyNetPayBoost, saved = b.amount;
      b.amount = amount;
      try { return runProjection({ ...base, scenario: 'average', wrosMonthly: null }); } finally { b.amount = saved; }
    };
    const withB = stageCase(800), withoutB = stageCase(0);
    const inW = (r: typeof withB, ym: string) => r.monthly.find(p => p.ym === ym)!.inWros;
    expect(inW(withB, '2026-12') - inW(withoutB, '2026-12')).toBeCloseTo(0, 6);
    for (const ym of ['2027-01', '2027-08', '2028-05']) expect(inW(withB, ym) - inW(withoutB, ym)).toBeCloseTo(800, 6);
    for (const ym of ['2028-06', '2030-01']) expect(inW(withB, ym) - inW(withoutB, ym)).toBeCloseTo(0, 6);
  });

  test('spending path: $5,500 baseline flat to 2028, 4% growth, +20% step-up in Jun 2033, housing on top', () => {
    const base0 = (y: number, m: number) => monthlySpend(y, m, 5500, 4, 20) - monthlyHousing(y, m).total;
    expect(base0(2026, 12)).toBeCloseTo(5500, 6);
    expect(base0(2028, 6)).toBeCloseTo(5500, 6);
    expect(base0(2033, 5)).toBeCloseTo(5500 * 1.04 ** 5, 6);
    expect(base0(2033, 6)).toBeCloseTo(5500 * 1.04 ** 5 * 1.2, 6);
    expect(base0(2040, 1)).toBeCloseTo(5500 * 1.04 ** 12 * 1.2, 6);
    expect(SPEND_NOW_MONTHLY).toBe(5500);
    expect(SPEND_GROWTH_PCT).toBe(4);
    expect(SPEND_ATTENDING_STEP_UP_PCT).toBe(20);
    expect(Object.values(defaultStages()).every(st => !('spendMonthly' in st))).toBe(true);
  });

  test('housing: $0 to Jun 2028, rent $2,500 from Jul 2028 growing 3.5% each July, mortgage from Jan 2035', () => {
    expect(monthlyHousing(2026, 12).total).toBe(0);
    expect(monthlyHousing(2028, 6).total).toBe(0);
    expect(monthlyHousing(2028, 7).rent).toBe(2500);
    expect(monthlyHousing(2029, 6).rent).toBe(2500);
    expect(monthlyHousing(2029, 7).rent).toBeCloseTo(2500 * 1.035, 6);
    expect(monthlyHousing(2034, 12).rent).toBeCloseTo(2500 * 1.035 ** 6, 6);
    expect(monthlyHousing(2034, 12).mortgage).toBe(0);
    const jan35 = monthlyHousing(2035, 1);
    expect(jan35.rent).toBe(0);
    expect(jan35.mortgage).toBeCloseTo(12_641.36, 1);
    expect(mortgagePayment()).toBeCloseTo(12_641.36, 1);
    expect(jan35.carry).toBeCloseTo(2_500_000 * 0.0175 / 12, 6);
    expect(monthlyHousing(2035, 12).mortgage).toBeCloseTo(jan35.mortgage, 6);
    expect(monthlyHousing(2036, 1).carry).toBeCloseTo(jan35.carry * 1.03, 6);
    expect(monthlyHousing(2040, 6).total).toBeCloseTo(12_641.36 + 2_500_000 * 0.0175 / 12 * 1.03 ** 5, 1);
    expect(HOUSING.buyYM).toEqual([2035, 1]);
    const m = (ym: string) => runs.average.monthly.find(p => p.ym === ym)!;
    expect(m('2028-12').housing).toBeCloseTo(2500, 6);
    expect(m('2035-01').housing).toBeCloseTo(jan35.total, 6);
    expect(m('2034-12').housing).toBeLessThan(4000);
  });

  test('leftover WROS stays positive through 2061 in the default plan; shortfalls are clamped at $0 and warned', () => {
    const stage = runProjection({ ...base, scenario: 'average', wrosMonthly: null });
    expect(stage.warnings).toEqual([]);
    expect(stage.monthly.every(p => p.inWros > 0)).toBe(true);
    const tight = runProjection({ ...base, scenario: 'average', wrosMonthly: null, spendNowMonthly: 14000 });
    expect(tight.monthly.every(p => p.inWros >= 0)).toBe(true);
    expect(tight.monthly.some(p => p.inWros === 0)).toBe(true);
    expect(tight.warnings.length).toBe(1);
  });

  test('higher current spend or higher growth lowers the stage-math WROS balance', () => {
    const hi = runProjection({ ...base, scenario: 'average', wrosMonthly: null, spendNowMonthly: 8000 });
    const lo = runProjection({ ...base, scenario: 'average', wrosMonthly: null, spendNowMonthly: 5000 });
    expect(at(hi, 2040).wros).toBeLessThan(at(lo, 2040).wros);
    const fast = runProjection({ ...base, scenario: 'average', wrosMonthly: null, spendInflationPct: 6 });
    const slow = runProjection({ ...base, scenario: 'average', wrosMonthly: null, spendInflationPct: 2 });
    expect(at(fast, 2040).wros).toBeLessThan(at(slow, 2040).wros);
  });

  test('horizon runs through Dec 2061 with sane finite numbers', () => {
    for (const s of SCENARIOS) {
      const r = runs[s];
      expect(r.series[r.series.length - 1].year).toBe(`${PROJECTION_END_YEAR}`);
      expect(r.monthly[r.monthly.length - 1].ym).toBe('2061-12');
      for (const p of r.monthly) for (const k of ['k401', 'roth', 'hsa', 'wros', 'net'] as const) {
        expect(Number.isFinite(p[k])).toBe(true);
        expect(p[k]).toBeGreaterThanOrEqual(0);
      }
    }
    const nets = runs.average.series.map(p => p.net);
    for (let i = 1; i < nets.length; i++) expect(nets[i]).toBeGreaterThan(nets[i - 1]);
  });

  test('table years: dense through 2037, then every 5th and milestone years; toggle shows all', () => {
    expect(tableYears(2026, false)).toEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037, 2040, 2045, 2050, 2055, 2060, 2061]);
    expect(tableYears(2026, true)).toHaveLength(2061 - 2026 + 1);
  });

  const row = (month: string, wros: number): MonthContributions => ({ month, '401k': 0, employer_match: 0, hsa: 0, hsa_employer: 0, roth: 0, wros });
  test('actual WROS average = deposits from first deposit month through current month inclusive / months in span', () => {
    const rows = [row('2026-08', 0), row('2026-09', 0), row('2026-10', 3000), row('2026-12', 7500)];
    const a = actualWrosAverage(rows, '2026-12')!;
    expect(a.months).toBe(3);
    expect(a.monthly).toBe(3500);
    expect(a.label).toContain('$10,500');
    expect(actualWrosAverage(rows, '2026-11')!.monthly).toBe(1500);
    expect(actualWrosAverage([row('2026-09', 0)], '2026-12')).toBeNull();
  });
});
