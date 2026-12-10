/** Shared contract for verified market observations and dashboard summaries.
 * Prices must never be compared unless currency, unit and statistic match.
 */
export type VerificationStatus = 'VERIFIED' | 'UNVERIFIED' | 'QUARANTINED';
export type PriceStatistic = 'MODAL' | 'MINIMUM' | 'MAXIMUM' | 'AVERAGE';

export interface MarketObservation {
  id: string;
  commodity: string;
  market: string;
  district: string | null;
  state: string | null;
  variety: string | null;
  observationDate: string; // YYYY-MM-DD
  minimumPrice: number | null;
  maximumPrice: number | null;
  modalPrice: number | null;
  averagePrice: number | null;
  currency: 'INR';
  unit: string | null;
  statistic: PriceStatistic;
  source: string;
  sourceUrl: string | null;
  verificationStatus: VerificationStatus;
  dataClass: 'PRODUCTION' | 'DEMO';
}

export interface MarketFilters {
  commodity?: string;
  market?: string;
  district?: string;
  state?: string;
  variety?: string;
  fromDate?: string;
  toDate?: string;
  statistic: PriceStatistic;
  currency: 'INR';
  unit: string;
}

export interface DashboardSummary {
  status: 'AVAILABLE' | 'UNAVAILABLE';
  reason: string | null;
  latest: MarketObservation | null;
  previousComparable: MarketObservation | null;
  priceChange: number | null;
  priceChangePercent: number | null;
  compatibleObservationCount: number;
  latestObservedAt: string | null;
  verifiedCoveragePercent: number | null;
  quarantinedRecordCount: number | null;
}

const numericForStatistic: Record<PriceStatistic, keyof Pick<MarketObservation,
  'minimumPrice' | 'maximumPrice' | 'modalPrice' | 'averagePrice'>> = {
  MINIMUM: 'minimumPrice',
  MAXIMUM: 'maximumPrice',
  MODAL: 'modalPrice',
  AVERAGE: 'averagePrice',
};

export function isTrainingEligible(record: MarketObservation): boolean {
  return record.verificationStatus === 'VERIFIED' && record.dataClass === 'PRODUCTION';
}

export function validateMarketObservation(value: unknown): value is MarketObservation {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<MarketObservation>;
  const validPrice = (n: unknown) => n === null || (typeof n === 'number' && Number.isFinite(n) && n >= 0);
  return typeof row.id === 'string' && row.id.length > 0
    && typeof row.commodity === 'string' && row.commodity.length > 0
    && typeof row.market === 'string' && row.market.length > 0
    && typeof row.observationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.observationDate)
    && ['minimumPrice', 'maximumPrice', 'modalPrice', 'averagePrice'].every((k) => validPrice(row[k as keyof MarketObservation]))
    && row.currency === 'INR'
    && (row.unit === null || typeof row.unit === 'string' && row.unit.length > 0)
    && ['MODAL', 'MINIMUM', 'MAXIMUM', 'AVERAGE'].includes(String(row.statistic))
    && typeof row.source === 'string' && row.source.length > 0
    && ['VERIFIED', 'UNVERIFIED', 'QUARANTINED'].includes(String(row.verificationStatus))
    && ['PRODUCTION', 'DEMO'].includes(String(row.dataClass));
}

export function summarizeMarketObservations(
  records: readonly MarketObservation[],
  filters: MarketFilters,
): DashboardSummary {
  const field = numericForStatistic[filters.statistic];
  const compatible = records.filter((r) =>
    r.verificationStatus === 'VERIFIED'
    && r.dataClass === 'PRODUCTION'
    && r.currency === filters.currency
    && r.unit === filters.unit
    && r.statistic === filters.statistic
    && r[field] !== null
    && (!filters.commodity || r.commodity === filters.commodity)
    && (!filters.market || r.market === filters.market)
    && (!filters.district || r.district === filters.district)
    && (!filters.state || r.state === filters.state)
    && (!filters.variety || r.variety === filters.variety)
    && (!filters.fromDate || r.observationDate >= filters.fromDate)
    && (!filters.toDate || r.observationDate <= filters.toDate),
  ).sort((a, b) => b.observationDate.localeCompare(a.observationDate));

  const latest = compatible[0] ?? null;
  const previousComparable = latest
    ? compatible.find((r) => r.observationDate < latest.observationDate && r.market === latest.market && r.commodity === latest.commodity && r.variety === latest.variety) ?? null
    : null;
  const current = latest?.[field] ?? null;
  const previous = previousComparable?.[field] ?? null;
  const delta = current !== null && previous !== null ? current - previous : null;
  return {
    status: latest ? 'AVAILABLE' : 'UNAVAILABLE',
    reason: latest ? null : 'No verified production observations match the selected commodity, market, date range, statistic, currency and unit.',
    latest,
    previousComparable,
    priceChange: delta,
    priceChangePercent: delta !== null && previous !== null && previous !== 0 ? (delta / previous) * 100 : null,
    compatibleObservationCount: compatible.length,
    latestObservedAt: latest?.observationDate ?? null,
    verifiedCoveragePercent: null,
    quarantinedRecordCount: null,
  };
}
