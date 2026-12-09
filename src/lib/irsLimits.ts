export interface IrsLimits {
  k401: number;
  roth: number;
  hsaSelf: number;
  hsaFamily: number;
}

export const IRS_LIMITS: Record<number, IrsLimits> = {
  2026: { k401: 24_500, roth: 7_500, hsaSelf: 4_400, hsaFamily: 8_750 },
  2027: { k401: 24_500, roth: 7_500, hsaSelf: 4_500, hsaFamily: 9_000 },
};

const LAST_TABLE_YEAR = 2027;
const LIMIT_GROWTH = 0.02;

export function irsLimits(year: number): IrsLimits {
  const known = IRS_LIMITS[year];
  if (known) return known;
  if (year < 2026) return IRS_LIMITS[2026];
  const base = IRS_LIMITS[LAST_TABLE_YEAR];
  const g = Math.pow(1 + LIMIT_GROWTH, year - LAST_TABLE_YEAR);
  return {
    k401: Math.round(base.k401 * g / 100) * 100,
    roth: Math.round(base.roth * g / 500) * 500,
    hsaSelf: Math.round(base.hsaSelf * g / 50) * 50,
    hsaFamily: Math.round(base.hsaFamily * g / 50) * 50,
  };
}
