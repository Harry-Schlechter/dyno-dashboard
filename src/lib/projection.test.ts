import { describe, test, expect } from '@jest/globals';
import { runProjection, defaultStages, LEGACY_FLAT_RETURN_PCT } from './projection';
import { SCENARIOS, blendedReturns, blendedRateRows } from './returnAssumptions';

const start = { start401k: 25625.34, startRoth: 7047.03, startHSA: 3928.67, startWROS: 46356.46, anchorYM: [2026, 12] as [number, number] };
const base = { ...start, spendInflationPct: 5, stages: defaultStages() };
const at = (r: ReturnType<typeof runProjection>, y: number) => r.series.find(p => p.year === `${y}`)!;

describe('scenario projection replay', () => {
  const runs = Object.fromEntries(SCENARIOS.map(s => [s, runProjection({ ...base, scenario: s })])) as Record<string, ReturnType<typeof runProjection>>;

  test('pessimistic < average < optimistic for every account and the total', () => {
    for (const y of [2030, 2034, 2036]) {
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
    const lines = SCENARIOS.flatMap(s => [2030, 2034, 2036].map(y => {
      const p = at(runs[s], y);
      return `${s.padEnd(11)} ${y} 401k ${Math.round(p.k401)} roth ${Math.round(p.roth)} hsa ${Math.round(p.hsa)} wros ${Math.round(p.wros)} total ${Math.round(p.net)}`;
    }));
    console.log(lines.join('\n'));
  });
});
