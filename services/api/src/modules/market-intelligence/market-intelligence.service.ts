import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

type MarketRow = {
  market: string;
  district: string;
  state: string;
  commodity: string;
  variety: string | null;
  grade: string | null;
  date: string;
  minimumPrice: string | number | null;
  maximumPrice: string | number | null;
  modalPrice: string | number;
  source: string;
  priceUnit: string | null;
  totalCount: string | number;
};

@Injectable()
export class MarketIntelligenceService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  private detectPatterns(question: string, terms: string[]) {
    const q = question.toLowerCase();
    return terms
      .filter((term) => q.includes(term))
      .map((term) => `%${term}%`);
  }

  async query(question: string, includeAI: boolean) {
    const q = question.toLowerCase();

    const marketPatterns = this.detectPatterns(q, [
      'thirthahalli',
      'tirthahalli',
      'sagar',
      'shikaripura',
      'shivamogga',
      'shimoga',
      'bhadravathi',
      'hosanagar',
      'soraba',
    ]);

    const commodityPatterns = this.detectPatterns(q, [
      'arecanut',
      'betelnut',
      'supari',
      'paddy',
      'rice',
      'ginger',
      'maize',
      'corn',
      'black pepper',
      'pepper',
      'coconut',
      'coffee',
      'finger millet',
      'ragi',
    ]);

    const varietyPatterns = this.detectPatterns(q, [
      'rashi',
      'chali',
      'churu',
      'sippegotu',
      'gorabalu',
      'kempugotu',
      'bilegotu',
      'cqca',
      'other',
      'local',
      'faq',
    ]);

    const marketFilter = marketPatterns.length ? marketPatterns : null;
    const commodityFilter = commodityPatterns.length
      ? commodityPatterns
      : null;
    const varietyFilter = varietyPatterns.length
      ? varietyPatterns
      : null;

    try {
      const rows: MarketRow[] = await this.dataSource.query(
        `
        SELECT
          m.name AS market,
          m.district AS district,
          m.state AS state,
          c.name AS commodity,
          p.variety AS variety,
          p.grade AS grade,
          to_char(p.price_date, 'DD/MM/YYYY') AS date,
          p.min_price AS "minimumPrice",
          p.max_price AS "maximumPrice",
          p.modal_price AS "modalPrice",
          p.source_name AS source,
          p.price_unit AS "priceUnit",
          count(*) OVER() AS "totalCount"
        FROM market_prices p
        JOIN mandis m ON m.id = p.mandi_id
        JOIN commodities c ON c.id = p.commodity_id
        WHERE
          ($1::text[] IS NULL OR
            EXISTS (
              SELECT 1 FROM unnest($1::text[]) pattern
              WHERE m.name ILIKE pattern
            ))
          AND
          ($2::text[] IS NULL OR
            EXISTS (
              SELECT 1 FROM unnest($2::text[]) pattern
              WHERE c.name ILIKE pattern
            ))
          AND
          ($3::text[] IS NULL OR
            EXISTS (
              SELECT 1 FROM unnest($3::text[]) pattern
              WHERE COALESCE(p.variety, '') ILIKE pattern
            ))
        ORDER BY p.price_date DESC, m.name, c.name, p.variety
        LIMIT 200
        `,
        [marketFilter, commodityFilter, varietyFilter],
      );

      const observations = rows.map((r) => ({
        market: r.market,
        district: r.district,
        state: r.state,
        commodity: r.commodity,
        variety: r.variety,
        grade: r.grade,
        date: r.date,
        minimumPrice:
          r.minimumPrice === null ? null : Number(r.minimumPrice),
        maximumPrice:
          r.maximumPrice === null ? null : Number(r.maximumPrice),
        modalPrice: Number(r.modalPrice),
        source: r.source,
      }));

      const count = rows.length
        ? Number(rows[0].totalCount)
        : 0;

      const prices = observations
        .map((r) => r.modalPrice)
        .filter((v) => Number.isFinite(v));

      const highest = observations.reduce(
        (best, row) =>
          !best || row.modalPrice > best.modalPrice ? row : best,
        null as (typeof observations[number]) | null,
      );

      const lowest = observations.reduce(
        (best, row) =>
          !best || row.modalPrice < best.modalPrice ? row : best,
        null as (typeof observations[number]) | null,
      );

      const dates = observations
        .map((r) => r.date)
        .filter(Boolean);

      const parseDate = (value: string) => {
        const [d, m, y] = value.split('/');
        return new Date(Number(y), Number(m) - 1, Number(d)).getTime();
      };

      dates.sort((a, b) => parseDate(a) - parseDate(b));

      const uniqueSources = [
        ...new Set(observations.map((r) => r.source).filter(Boolean)),
      ];

      return {
        success: true,
        query: question,
        market: marketPatterns.length
          ? marketPatterns[0].replaceAll('%', '')
          : 'all',
        commodity: commodityPatterns.length
          ? commodityPatterns[0].replaceAll('%', '')
          : 'all',
        variety: varietyPatterns.length
          ? varietyPatterns[0].replaceAll('%', '')
          : null,
        observationCount: count,
        observations,
        summary: {
          highestModalPrice: highest?.modalPrice ?? null,
          highestVariety: highest?.variety ?? null,
          lowestModalPrice: lowest?.modalPrice ?? null,
          lowestVariety: lowest?.variety ?? null,
          averageModalPrice: prices.length
            ? Number(
                (prices.reduce((sum, value) => sum + value, 0) /
                  prices.length).toFixed(2),
              )
            : null,
          observationDateFrom: dates[0] ?? null,
          observationDateTo: dates[dates.length - 1] ?? null,
        },
        currency: 'INR',
        priceUnit: null,
        unitDisclosure:
          'The source API row does not explicitly provide a price unit. Do not treat an inferred unit as source-verified.',
        source: uniqueSources.join('; ') || 'AGMARKNET via data.gov.in',
        dataDisclaimer:
          'Source-reported observations, not guaranteed transaction prices or confirmation of today’s live prices.',
        averageDisclaimer:
          'Arithmetic average of retrieved modal observations; not volume-weighted.',
        aiExplanation: null,
        pagination: {
          returned: observations.length,
          total: count,
          limit: 200,
          truncated: count > observations.length,
        },
        aiAvailable: false,
        aiNotice: includeAI
          ? 'AI explanations are temporarily disabled while database-backed retrieval is active.'
          : null,
      };
    } catch (error) {
      console.error('[MarketIntelligence PostgreSQL]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve market intelligence from PostgreSQL',
      );
    }
  }



  async verifiedPrices(
    page: number,
    limit: number,
    market: string | null,
    commodity: string | null,
  ) {
    try {
      const offset = (page - 1) * limit;

      const rows = await this.dataSource.query(
        `
        SELECT
          p.id AS id,
          m.name AS market,
          m.district AS district,
          m.state AS state,
          m.pincode AS pincode,
          c.name AS commodity,
          p.variety AS variety,
          p.grade AS grade,
          to_char(p.price_date, 'YYYY-MM-DD') AS "priceDate",
          p.min_price AS "minimumPrice",
          p.max_price AS "maximumPrice",
          p.modal_price AS "modalPrice",
          p.price_unit AS "priceUnit",
          p.source_name AS source,
          p.source_url AS "sourceUrl",
          p.verified_at AS "verifiedAt"
        FROM market_prices p
        JOIN mandis m ON m.id = p.mandi_id
        JOIN commodities c ON c.id = p.commodity_id
        WHERE p.verification_status = 'verified'
          AND ($1::text IS NULL OR m.name ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%')
        ORDER BY p.price_date DESC, m.name, c.name, p.variety
        LIMIT $3 OFFSET $4
        `,
        [market, commodity, limit, offset],
      );

      const countRows = await this.dataSource.query(
        `
        SELECT COUNT(*)::int AS total
        FROM market_prices p
        JOIN mandis m ON m.id = p.mandi_id
        JOIN commodities c ON c.id = p.commodity_id
        WHERE p.verification_status = 'verified'
          AND ($1::text IS NULL OR m.name ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%')
        `,
        [market, commodity],
      );

      const total = Number(countRows[0]?.total ?? 0);

      return {
        success: true,
        data: rows.map((row: any) => ({
          id: row.id,
          market: row.market,
          district: row.district,
          state: row.state,
          pincode: row.pincode ?? null,
          commodity: row.commodity,
          variety: row.variety,
          grade: row.grade,
          priceDate: row.priceDate,
          minimumPrice: row.minimumPrice == null ? null : Number(row.minimumPrice),
          maximumPrice: row.maximumPrice == null ? null : Number(row.maximumPrice),
          modalPrice: row.modalPrice == null ? null : Number(row.modalPrice),
          priceUnit: row.priceUnit ?? null,
          source: row.source,
          sourceUrl: row.sourceUrl ?? null,
          verifiedAt: row.verifiedAt ?? null,
          verificationStatus: 'verified',
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          returned: rows.length,
        },
        currency: 'INR',
        priceUnit: null,
        unitDisclosure: 'Each record retains its source-reported price unit. A missing unit is not inferred.',
        dataDisclaimer: 'Verified source-reported observations; not guaranteed transaction prices or confirmation of today’s live prices.',
      };
    } catch (error) {
      console.error('[VerifiedMarketPrices PostgreSQL]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve verified market prices from PostgreSQL',
      );
    }
  }

  async sourceHealth() {
    try {
      const rows = await this.dataSource.query(`
        SELECT
          COUNT(*)::int AS "databaseRecordCount",
          COUNT(*) FILTER (WHERE verification_status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE verification_status = 'verified')::int AS verified,
          MAX(price_date)::text AS "lastLocalPriceDate",
          COUNT(*) FILTER (WHERE source_name = 'AGMARKNET via data.gov.in')::int AS agmarknet_count,
          COUNT(*) FILTER (WHERE source_name = 'AGMARKNET via data.gov.in' AND verification_status = 'pending')::int AS agmarknet_pending,
          COUNT(*) FILTER (WHERE source_name = 'AGMARKNET via data.gov.in' AND verification_status = 'verified')::int AS agmarknet_verified,
          MAX(price_date) FILTER (WHERE source_name = 'AGMARKNET via data.gov.in')::text AS agmarknet_latest_date,
          COUNT(*) FILTER (WHERE source_name = 'KRAMA Karnataka')::int AS krama_count,
          COUNT(*) FILTER (WHERE source_name = 'KRAMA Karnataka' AND verification_status = 'pending')::int AS krama_pending,
          COUNT(*) FILTER (WHERE source_name = 'KRAMA Karnataka' AND verification_status = 'verified')::int AS krama_verified,
          MAX(price_date) FILTER (WHERE source_name = 'KRAMA Karnataka')::text AS krama_latest_date
        FROM market_prices
      `);

      const db = rows[0] ?? {};
      const reportCandidates = [
        resolve(process.cwd(), 'data/market-intelligence/source_health.json'),
        resolve(process.cwd(), '../../data/market-intelligence/source_health.json'),
      ];
      const reportPath = process.env.KRUSHIK_SOURCE_HEALTH_FILE ||
        reportCandidates.find(existsSync);

      let collector: Record<string, unknown> | null = null;
      if (reportPath) {
        try {
          collector = JSON.parse(await readFile(reportPath, 'utf8'));
        } catch {
          collector = null;
        }
      }

      return {
        success: true,
        overallStatus: collector?.overall_status ?? 'MONITOR_REPORT_UNAVAILABLE',
        collectionStatus: collector?.collection_status ?? 'unknown',
        apiRecordsFetched: collector?.api_records_fetched ?? null,
        localMarketMatches: collector?.local_market_matches ?? null,
        newLocalRecords: collector?.new_local_records ?? null,
        checkedAt: collector?.checked_at ?? null,
        databaseStatus: 'ok',
        databaseRecordCount: Number(db.databaseRecordCount ?? 0),
        pendingCount: Number(db.pending ?? 0),
        verifiedCount: Number(db.verified ?? 0),
        lastLocalPriceDate: db.lastLocalPriceDate || null,
        sourceBreakdown: {
          agmarknet: {
            source: 'AGMARKNET via data.gov.in',
            totalRecords: Number(db.agmarknet_count ?? 0),
            pendingCount: Number(db.agmarknet_pending ?? 0),
            verifiedCount: Number(db.agmarknet_verified ?? 0),
            latestPriceDate: db.agmarknet_latest_date || null,
            collectionStatus: collector?.collection_status ?? 'unknown',
            overallStatus: collector?.overall_status ?? 'MONITOR_REPORT_UNAVAILABLE',
            checkedAt: collector?.checked_at ?? null,
          },
          krama: {
            source: 'KRAMA Karnataka',
            totalRecords: Number(db.krama_count ?? 0),
            pendingCount: Number(db.krama_pending ?? 0),
            verifiedCount: Number(db.krama_verified ?? 0),
            latestPriceDate: db.krama_latest_date || null,
            collectionStatus: Number(db.krama_count ?? 0) > 0 ? 'records_available' : 'no_records',
          },
        },
        localPriceAgeDays: collector?.local_price_age_days ?? null,
        staleThresholdDays: collector?.stale_threshold_days ?? 2,
        error: collector?.error ?? null,
      };
    } catch (error) {
      console.error('[MarketIntelligence source health]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve source health from PostgreSQL',
      );
    }
  }

  async locations() {
    try {
      const mandiRows = await this.dataSource.query(`
        SELECT DISTINCT
          TRIM(state) AS state,
          TRIM(district) AS district,
          TRIM(name) AS market,
          NULLIF(TRIM(COALESCE(pincode, '')), '') AS pincode
        FROM mandis
        WHERE is_active = true
        ORDER BY state, district, market
      `);

      const commodityRows = await this.dataSource.query(`
        SELECT DISTINCT TRIM(name) AS commodity
        FROM commodities
        ORDER BY commodity
      `);

      return {
        success: true,
        mandis: mandiRows.map((r: any) => ({
          state: r.state || '',
          district: r.district || '',
          market: r.market || '',
          pincode: r.pincode || null,
        })),
        commodities: commodityRows
          .map((r: any) => r.commodity)
          .filter(Boolean),
      };
    } catch (error) {
      console.error('[MarketLocations PostgreSQL]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve mandi locations from PostgreSQL',
      );
    }
  }

  async trends(
    market: string | null,
    commodity: string | null,
    days: number,
    period: 'day' | 'week' | 'month',
    state: string | null = null,
    district: string | null = null,
    pincode: string | null = null,
    fromDate: string | null = null,
    toDate: string | null = null,
  ) {
    try {
      const rows = await this.dataSource.query(
        `
        SELECT
          to_char(
            date_trunc($1, p.price_date::timestamp),
            'YYYY-MM-DD'
          ) AS "periodStart",
          ROUND(
            (AVG(p.modal_price) FILTER (
              WHERE p.verification_status = 'verified'
            ))::numeric,
            2
          ) AS "averageModalPrice",
          MIN(p.modal_price) FILTER (
            WHERE p.verification_status = 'verified'
          ) AS "minimumModalPrice",
          MAX(p.modal_price) FILTER (
            WHERE p.verification_status = 'verified'
          ) AS "maximumModalPrice",
          COUNT(*)::int AS "observationCount",
          COUNT(*) FILTER (
            WHERE p.verification_status = 'pending'
          )::int AS "pendingCount",
          COUNT(*) FILTER (
            WHERE p.verification_status = 'verified'
          )::int AS "verifiedCount",
          COUNT(*) FILTER (
            WHERE p.source_name = 'AGMARKNET via data.gov.in'
          )::int AS "agmarknetCount",
          COUNT(*) FILTER (
            WHERE p.source_name = 'KRAMA Karnataka'
          )::int AS "kramaCount"
        FROM market_prices p
        JOIN mandis m ON m.id = p.mandi_id
        JOIN commodities c ON c.id = p.commodity_id
        WHERE
          ($8::date IS NOT NULL OR p.price_date >= CURRENT_DATE - ($2::int * INTERVAL '1 day'))
          AND ($8::date IS NULL OR p.price_date >= $8::date)
          AND ($9::date IS NULL OR p.price_date <= $9::date)
          AND ($3::text IS NULL OR m.name ILIKE $3)
          AND ($4::text IS NULL OR c.name ILIKE $4)
          AND ($5::text IS NULL OR m.state ILIKE $5)
          AND ($6::text IS NULL OR m.district ILIKE $6)
          AND ($7::text IS NULL OR COALESCE(m.pincode, '') ILIKE $7)
        GROUP BY date_trunc($1, p.price_date::timestamp)
        ORDER BY date_trunc($1, p.price_date::timestamp)
        `,
        [
          period,
          days,
          market ? `%${market}%` : null,
          commodity ? `%${commodity}%` : null,
          state ? `%${state}%` : null,
          district ? `%${district}%` : null,
          pincode ? `%${pincode}%` : null,
          fromDate,
          toDate,
        ],
      );

      const points = rows.map((row: any) => ({
        periodStart: row.periodStart,
        averageModalPrice:
          row.averageModalPrice == null ? null : Number(row.averageModalPrice),
        minimumModalPrice:
          row.minimumModalPrice == null ? null : Number(row.minimumModalPrice),
        maximumModalPrice:
          row.maximumModalPrice == null ? null : Number(row.maximumModalPrice),
        observationCount: Number(row.observationCount),
        pendingCount: Number(row.pendingCount),
        verifiedCount: Number(row.verifiedCount),
        agmarknetCount: Number(row.agmarknetCount),
        kramaCount: Number(row.kramaCount),
      }));

      const totalObservations = points.reduce(
        (sum: number, point: any) => sum + point.observationCount,
        0,
      );

      const verifiedObservations = points.reduce(
        (sum: number, point: any) => sum + point.verifiedCount,
        0,
      );
      const verifiedPeriods = points.filter(
        (point: any) => point.verifiedCount > 0,
      ).length;
      const distinctPeriods = points.length;
      const sufficientHistory =
        verifiedPeriods >= 7 && verifiedObservations >= 7;

      return {
        success: true,
        filters: {
          market,
          commodity,
          days,
          period,
        },
        periodCount: distinctPeriods,
        totalObservations,
        verifiedObservations,
        points,
        sufficientHistory,
        historyNotice: sufficientHistory
          ? null
          : 'Limited verified historical observations. More verified daily market data is needed before reliable trend interpretation or forecasting.',
        verificationNotice:
          'Historical price statistics use verified observations only. Pending observations are counted separately and excluded from price calculations.',
        currency: 'INR',
        priceUnit: null,
        unitDisclosure:
          'The source API does not explicitly provide a price unit. No unit is inferred.',
        source: [
          points.some((point: any) => point.agmarknetCount > 0)
            ? 'AGMARKNET via data.gov.in' : null,
          points.some((point: any) => point.kramaCount > 0)
            ? 'KRAMA Karnataka' : null,
        ].filter(Boolean).join('; ') || 'No source observations',
        sourceBreakdown: {
          agmarknet: points.reduce(
            (sum: number, point: any) => sum + point.agmarknetCount, 0
          ),
          krama: points.reduce(
            (sum: number, point: any) => sum + point.kramaCount, 0
          ),
        },
        dataDisclaimer:
          'Historical source-reported observations are not guaranteed transaction prices.',
      };
    } catch (error) {
      console.error('[MarketTrends PostgreSQL]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve historical market trends from PostgreSQL',
      );
    }
  }



  async agmarknetDailyHistory(
    market: string | null,
    commodity: string | null,
    variety: string | null,
    fromDate: string | null,
    toDate: string | null,
  ) {
    try {
      const archiveCandidates = [
        resolve(process.cwd(), 'data/market-intelligence/daily/agmarknet_daily_prices.jsonl'),
        resolve(process.cwd(), '../data/market-intelligence/daily/agmarknet_daily_prices.jsonl'),
        resolve(process.cwd(), '../../data/market-intelligence/daily/agmarknet_daily_prices.jsonl'),
      ];

      const archivePath = archiveCandidates.find((path) => existsSync(path));

      if (!archivePath) {
        throw new Error('AGMARKNET daily archive file was not found');
      }

      const content = await readFile(archivePath, 'utf8');
      const records = content.split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line));

      const normalized = records.filter((record: any) => {
        if (
          record.observation_type !== 'market_daily_variety_price' ||
          typeof record.observation_date !== 'string' ||
          typeof record.market !== 'string' ||
          typeof record.commodity !== 'string' ||
          typeof record.variety !== 'string' ||
          !['reported', 'not_reported'].includes(record.price_status) ||
          typeof record.unit !== 'string' ||
          typeof record.source !== 'string'
        ) {
          throw new Error('Archive contains a record with an invalid schema');
        }

        if (
          record.price_status === 'reported' &&
          (typeof record.price !== 'number' ||
           !Number.isFinite(record.price) ||
           record.price <= 0)
        ) {
          throw new Error('Archive contains an invalid reported price');
        }

        if (record.price_status === 'not_reported' && record.price !== null) {
          throw new Error('NR observation must retain a null price');
        }

        return true;
      });

      const filtered = normalized.filter((record: any) => {
        const matches = (value: string, filter: string | null) =>
          filter === null || value.toLowerCase().includes(filter.toLowerCase());

        return (
          matches(record.market, market) &&
          matches(record.commodity, commodity) &&
          matches(record.variety, variety) &&
          (fromDate === null || record.observation_date >= fromDate) &&
          (toDate === null || record.observation_date <= toDate)
        );
      }).sort((a: any, b: any) =>
        a.observation_date.localeCompare(b.observation_date) ||
        a.variety.localeCompare(b.variety)
      );

      const reportedCount = filtered.filter(
        (record: any) => record.price_status === 'reported',
      ).length;

      const notReportedCount = filtered.length - reportedCount;

      return {
        success: true,
        dataset: 'AGMARKNET 2.0 daily variety-wise prices',
        filters: { market, commodity, variety, fromDate, toDate },
        totalObservations: filtered.length,
        reportedCount,
        notReportedCount,
        units: [...new Set(filtered.map((record: any) => record.unit))],
        source: 'AGMARKNET 2.0',
        priceSemantics: 'Source-reported daily variety-wise prices; not assumed to be modal prices.',
        missingValueDisclosure: 'NR means not reported. It is not zero and is not interpolated.',
        records: filtered.map((record: any) => ({
          observationDate: record.observation_date,
          market: record.market,
          commodity: record.commodity,
          variety: record.variety,
          price: record.price,
          rawValue: record.raw_value,
          priceStatus: record.price_status,
          currency: record.currency,
          unit: record.unit,
          source: record.source,
          sourceUrl: record.source_url,
          fetchedAt: record.fetched_at,
          rawResponseSha256: record.raw_response_sha256,
        })),
        dataDisclaimer: 'These are source-reported observations, not guaranteed transaction prices or live quotes.',
      };
    } catch (error) {
      console.error('[AGMARKNET Daily Archive]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve AGMARKNET daily historical observations',
      );
    }
  }


  async mamcosDailyHistory(
    branch: string | null,
    variety: string | null,
    fromDate: string | null,
    toDate: string | null,
  ) {
    try {
      const archiveCandidates = [
        resolve(process.cwd(), 'data/market-intelligence/mamcos/mamcos_areca_rates.jsonl'),
        resolve(process.cwd(), '../data/market-intelligence/mamcos/mamcos_areca_rates.jsonl'),
        resolve(process.cwd(), '../../data/market-intelligence/mamcos/mamcos_areca_rates.jsonl'),
      ];

      const archivePath = archiveCandidates.find((path) => existsSync(path));
      if (!archivePath) {
        throw new Error('MAMCOS archive file was not found');
      }

      const content = await readFile(archivePath, 'utf8');
      const sourceRecords = content.split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line));

      const usable: any[] = [];
      let excludedRecords = 0;

      for (const record of sourceRecords) {
        if (
          record.observation_type !== 'cooperative_areca_rate' ||
          record.source !== 'MAMCOS' ||
          record.commodity !== 'Arecanut' ||
          record.unit !== 'Rs./Quintal' ||
          !['valid', 'flagged'].includes(record.validation_status) ||
          !Array.isArray(record.validation_issues) ||
          typeof record.raw_response_sha256 !== 'string'
        ) {
          throw new Error('MAMCOS archive contains an invalid record schema');
        }

        const hasIdentity =
          typeof record.branch === 'string' && record.branch.length > 0 &&
          typeof record.variety === 'string' && record.variety.length > 0 &&
          typeof record.observation_date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(record.observation_date);

        const min = record.minimum_price;
        const max = record.maximum_price;
        const validRange =
          typeof min === 'number' && Number.isFinite(min) && min > 0 &&
          typeof max === 'number' && Number.isFinite(max) && max > 0 &&
          min <= max;

        const avg = record.average_price;
        const validAverage =
          avg === null ||
          (typeof avg === 'number' && Number.isFinite(avg) && avg > 0);

        if (!validAverage) {
          throw new Error('MAMCOS archive contains an invalid average price');
        }

        if (!hasIdentity || !validRange) {
          excludedRecords += 1;
          continue;
        }

        usable.push(record);
      }

      const matches = (value: string, filter: string | null) =>
        filter === null || value.toLowerCase().includes(filter.toLowerCase());

      const filtered = usable.filter((record) =>
        matches(record.branch, branch) &&
        matches(record.variety, variety) &&
        (fromDate === null || record.observation_date >= fromDate) &&
        (toDate === null || record.observation_date <= toDate)
      ).sort((a, b) =>
        a.observation_date.localeCompare(b.observation_date) ||
        a.branch.localeCompare(b.branch) ||
        a.variety.localeCompare(b.variety)
      );

      return {
        success: true,
        dataset: 'MAMCOS cooperative arecanut branch rates',
        filters: { branch, variety, fromDate, toDate },
        sourceRecordCount: sourceRecords.length,
        usableObservationCount: usable.length,
        excludedMalformedRecordCount: excludedRecords,
        totalObservations: filtered.length,
        completeAverageCount: filtered.filter(
          (record) => record.average_price !== null,
        ).length,
        missingAverageCount: filtered.filter(
          (record) => record.average_price === null,
        ).length,
        source: 'MAMCOS',
        currency: 'INR',
        unit: 'Rs./Quintal',
        priceSemantics:
          'MAMCOS cooperative branch rates with source-reported minimum, maximum and average prices; not APMC modal prices.',
        records: filtered.map((record) => ({
          observationDate: record.observation_date,
          branch: record.branch,
          branchSource: record.branch_source,
          commodity: record.commodity,
          variety: record.variety,
          varietySource: record.variety_source,
          minimumPrice: record.minimum_price,
          maximumPrice: record.maximum_price,
          averagePrice: record.average_price,
          validationStatus: record.validation_status,
          validationIssues: record.validation_issues,
          currency: record.currency,
          unit: record.unit,
          source: record.source,
          sourceUrl: record.source_url,
          fetchedAt: record.fetched_at,
          rawRecordSha256: record.raw_record_sha256,
          rawResponseSha256: record.raw_response_sha256,
        })),
        disclaimer:
          'Cooperative branch rates are distinct from APMC modal prices and are not guaranteed transaction prices or live quotes.',
      };
    } catch (error) {
      console.error('[MAMCOS Daily Archive]', error);
      throw new InternalServerErrorException(
        'Unable to retrieve MAMCOS daily historical observations',
      );
    }
  }

  async monthlyForecasts() {
    const directoryCandidates = [
      resolve(process.cwd(), 'data/market-intelligence/forecasts'),
      resolve(process.cwd(), '../../data/market-intelligence/forecasts'),
      resolve(__dirname, '../../../../../data/market-intelligence/forecasts'),
    ];

    const directory = directoryCandidates.find(existsSync);
    if (!directory) {
      throw new InternalServerErrorException(
        'Experimental forecast directory is unavailable',
      );
    }

    try {
      const names = (await readdir(directory))
        .filter((name) => /^monthly_forecast_\d{8}T\d{6}Z\.json$/.test(name))
        .sort();

      if (!names.length) {
        throw new InternalServerErrorException(
          'No saved monthly forecast report is available',
        );
      }

      const latestFile = resolve(directory, names[names.length - 1]);
      const report = JSON.parse(await readFile(latestFile, 'utf8'));

      if (
        report?.forecast_type !== 'experimental_monthly_baseline' ||
        !Array.isArray(report.forecasts) ||
        report.forecasts.length === 0 ||
        report.forecast_count !== report.forecasts.length ||
        typeof report.target_month !== 'string' ||
        report.unit !== 'Rs./Quintal'
      ) {
        throw new Error('Forecast report failed schema validation');
      }

      const forecasts = report.forecasts.map((item: any) => {
        if (
          !item ||
          typeof item.series !== 'string' ||
          typeof item.forecast_price !== 'number' ||
          !Number.isFinite(item.forecast_price) ||
          item.forecast_price <= 0 ||
          item.unit !== 'Rs./Quintal' ||
          item.forecast_status !== 'experimental_not_production_approved'
        ) {
          throw new Error('Forecast record failed validation');
        }

        return {
          series: item.series,
          targetPeriod: item.target_period,
          latestCompletedObservation: item.latest_completed_observation,
          latestCompletedPrice: item.latest_completed_price,
          forecastPrice: item.forecast_price,
          unit: item.unit,
          selectedModel: item.selected_model,
          selectedModelLabel: item.selected_model_label,
          backtestMetrics: item.backtest_metrics,
          historicalMaeReferenceBand: item.historical_mae_reference_band,
          trainingObservations: item.training_observations,
          forecastStatus: item.forecast_status,
        };
      });

      return {
        success: true,
        forecastType: 'experimental_monthly_baseline',
        forecastStatus: 'experimental_not_production_approved',
        generatedAtUtc: report.generated_at_utc,
        forecastRunId: report.forecast_run_id,
        evaluationId: report.evaluation_id,
        market: report.market,
        commodity: report.commodity,
        source: report.source ?? null,
        latestCompletedMonth: report.latest_completed_month,
        targetMonth: report.target_month,
        forecastHorizonMonths: report.forecast_horizon_months,
        targetMonthHasPartialSourceObservations:
          report.target_month_has_partial_source_observations === true,
        currency: 'INR',
        unit: report.unit,
        forecastCount: forecasts.length,
        forecasts,
        skippedSeries: report.skipped_series ?? [],
        limitations: report.limitations ?? [],
        disclaimer:
          'Experimental monthly estimates only. These are not live mandi prices, guaranteed transaction prices, or production-approved predictions.',
        referenceBandDisclosure:
          'Historical MAE reference bands are not statistical prediction intervals.',
      };
    } catch (error) {
      if (error instanceof InternalServerErrorException) {
        throw error;
      }
      console.error('[ExperimentalMonthlyForecast]', error);
      throw new InternalServerErrorException(
        'Unable to read or validate the saved experimental forecast report',
      );
    }
  }

}
