'use client';

import { useCallback, useEffect, useState } from 'react';

type TrendPoint = {
  periodStart: string;
  averageModalPrice: number;
  minimumModalPrice: number;
  maximumModalPrice: number;
  observationCount: number;
  pendingCount: number;
  verifiedCount: number;
};

type TrendResult = {
  success: boolean;
  filters?: { market: string | null; commodity: string | null; days: number; period: string };
  periodCount?: number;
  totalObservations?: number;
  points?: TrendPoint[];
  sufficientHistory?: boolean;
  historyNotice?: string | null;
  verificationNotice?: string | null;
  priceUnit?: string | null;
  unitDisclosure?: string;
  source?: string;
  dataDisclaimer?: string;
  error?: string;
};

const money = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);

export default function HistoricalTrends() {
  const [period, setPeriod] = useState('day');
  const [days, setDays] = useState('90');
  const [data, setData] = useState<TrendResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        market: 'Thirthahalli',
        commodity: 'Arecanut',
        days,
        period,
      });
      const response = await fetch(`/api/market-intelligence?${params}`, {
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Unable to load historical trends.');
      }
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load historical trends.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [days, period]);

  useEffect(() => {
    void load();
  }, [load]);

  const points = data?.points ?? [];
  const values = points.flatMap(p => [p.minimumModalPrice, p.maximumModalPrice]);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 1;
  const spread = Math.max(1, max - min);

  return (
    <section className="trend-panel" aria-labelledby="trend-heading">
      <div className="trend-heading-row">
        <div>
          <p className="section-eyebrow">MARKET HISTORY</p>
          <h2 id="trend-heading">Historical Price Trends</h2>
          <p className="trend-subtitle">Thirthahalli · Arecanut</p>
        </div>
        <div className="trend-controls">
          <label>
            <span>Period</span>
            <select value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          <label>
            <span>Range</span>
            <select value={days} onChange={e => setDays(e.target.value)}>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="180">180 days</option>
              <option value="365">1 year</option>
            </select>
          </label>
        </div>
      </div>

      {loading && <p className="trend-message">Loading historical observations…</p>}
      {error && <p className="trend-error">{error}</p>}

      {!loading && !error && data && (
        <>
          <div className="trend-stats">
            <div><span>Periods found</span><strong>{data.periodCount ?? 0}</strong></div>
            <div><span>Observations</span><strong>{data.totalObservations ?? 0}</strong></div>
            <div><span>Verified</span><strong>{points.reduce((n, p) => n + p.verifiedCount, 0)}</strong></div>
            <div><span>Pending</span><strong>{points.reduce((n, p) => n + p.pendingCount, 0)}</strong></div>
          </div>

          {!data.sufficientHistory && (
            <div className="trend-warning">
              <strong>Limited historical data</strong>
              <p>{data.historyNotice || 'More observations are needed before reliable trend interpretation or forecasting.'}</p>
            </div>
          )}

          {points.length === 0 ? (
            <p className="trend-message">No observations found for this selection.</p>
          ) : (
            <div className="trend-chart-wrap">
              <div className="trend-chart-legend">
                <span><i className="legend-range" /> Minimum–maximum range</span>
                <span><i className="legend-average" /> Average modal price</span>
              </div>
              <div className="trend-chart">
                {points.map((p, index) => {
                  const left = points.length === 1 ? 50 : 5 + index * (90 / (points.length - 1));
                  const low = 90 - ((p.minimumModalPrice - min) / spread) * 75;
                  const high = 90 - ((p.maximumModalPrice - min) / spread) * 75;
                  const avg = 90 - ((p.averageModalPrice - min) / spread) * 75;
                  return (
                    <div className="trend-point" key={`${p.periodStart}-${index}`}>
                      <div className="trend-point-visual">
                        <span
                          className="trend-range-line"
                          style={{ left: `${left}%`, top: `${high}%`, height: `${Math.max(2, low - high)}%` }}
                          title={`Range ${money(p.minimumModalPrice)} – ${money(p.maximumModalPrice)}`}
                        />
                        <span
                          className="trend-average-dot"
                          style={{ left: `${left}%`, top: `${avg}%` }}
                          title={`Average ${money(p.averageModalPrice)}`}
                        />
                      </div>
                      <span className="trend-date">{p.periodStart}</span>
                      <strong>{money(p.averageModalPrice)}</strong>
                      <small>{p.observationCount} records</small>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.verificationNotice && (
            <p className="trend-disclosure">{data.verificationNotice}</p>
          )}
          {data.unitDisclosure && (
            <p className="trend-disclosure">{data.unitDisclosure}</p>
          )}
          <p className="trend-disclosure">
            Source: {data.source || 'Source not specified'}. {data.dataDisclaimer || 'Source-reported observations are not guaranteed transaction prices.'}
          </p>
        </>
      )}
    </section>
  );
}
