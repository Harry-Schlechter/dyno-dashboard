import { describe, test, expect } from '@jest/globals';
import {
  runProjection, defaultStages, LEGACY_FLAT_RETURN_PCT, STAGES, TAX_REFUNDS, PROJECTION_END_YEAR, MILESTONE_LABELS, tableYears,
  harryBase, sydneyBase,
} from './projection';
import { actualWrosAverage } from './wrosCases';
import type { MonthContributions } from '../hooks/useContributions';
import { SCENARIOS, blendedReturns, blendedRateRows } from './returnAssumptions';

const start = { start401k: 25625.34, startRoth: 7047.03, startHSA: 3928.67, startWROS: 46356.46, anchorYM: [2026, 12] as [number, number] };
const base = { ...start, spendInflationPct: 5, stages: defaultStages() };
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
    expect(m(hi, '2027-06').inWros).toBe(4000);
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
    expect(sydneyBase(2034, 6)).toBeCloseTo(275_000 * 1.03, 6);
    expect(MILESTONE_LABELS[2028]).toBe('Sydney starts residency');
    expect(MILESTONE_LABELS[2033]).toBe('Sydney attending');
    expect(MILESTONE_LABELS[2034]).toBe('8-year mark');
    const r = runs.average;
    const m = (ym: string) => r.monthly.find(p => p.ym === ym)!;
    expect(m('2028-06').in401k).toBeGreaterThan(m('2028-05').in401k + 1000);
    expect(r.milestones.map(x => x.year)).toEqual([2028, 2030, 2033, 2034, 2040, 2050, 2061]);
  });

  test('Harry: $165k, $183,750 from Apr 2027, then +5% only each April', () => {
    expect(harryBase(2027, 3)).toBe(165_000);
    expect(harryBase(2027, 4)).toBe(183_750);
    expect(harryBase(2027, 12)).toBe(183_750);
    expect(harryBase(2028, 3)).toBe(183_750);
    expect(harryBase(2028, 4)).toBeCloseTo(183_750 * 1.05, 6);
    expect(harryBase(2029, 3)).toBeCloseTo(183_750 * 1.05, 6);
    expect(harryBase(2029, 4)).toBeCloseTo(183_750 * 1.05 ** 2, 6);
  });

  test('tax refunds land in WROS in exactly Apr 2027 and Apr 2028', () => {
    const refundMonths = runs.average.monthly.filter(p => p.refund > 0).map(p => `${p.ym}:${p.refund}`);
    expect(refundMonths).toEqual(['2027-04:10000', '2028-04:10000']);
    const saved = TAX_REFUNDS.splice(0, TAX_REFUNDS.length);
    try {
      const without = runProjection({ ...base, scenario: 'average' });
      const mm = (res: typeof without, ym: string) => res.monthly.find(p => p.ym === ym)!;
      expect(mm(runs.average, '2027-03').wros).toBeCloseTo(mm(without, '2027-03').wros, 6);
      expect(mm(runs.average, '2027-04').wros - mm(without, '2027-04').wros).toBeCloseTo(10_000, 4);
      expect(mm(runs.average, '2028-03').wros).toBeGreaterThan(mm(without, '2028-03').wros + 10_000);
      expect(mm(runs.average, '2028-04').wros - mm(without, '2028-04').wros).toBeGreaterThan(20_000);
    } finally { TAX_REFUNDS.push(...saved); }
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
