import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

const ALLOWED_SOURCES = [
  'AGMARKNET via data.gov.in',
  'KRAMA Karnataka',
];

@Injectable()
export class MarketVerificationService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private checks(record: any) {
    const minimum = record.minPrice == null ? null : Number(record.minPrice);
    const maximum = record.maxPrice == null ? null : Number(record.maxPrice);
    const modal = Number(record.modalPrice);

    const priceRangeValid =
      Number.isFinite(modal) &&
      modal >= 0 &&
      (minimum === null || (Number.isFinite(minimum) && minimum >= 0 && minimum <= modal)) &&
      (maximum === null || (Number.isFinite(maximum) && maximum >= modal));

    const knownSource = ALLOWED_SOURCES.includes(record.sourceName);
    const hasSourceEvidence = Boolean(
      (record.sourceRecordId && String(record.sourceRecordId).trim()) ||
      (record.sourceUrl && String(record.sourceUrl).trim()),
    );
    const dateNotFuture = record.dateNotFuture === true;

    return {
      knownSource,
      hasSourceEvidence,
      priceRangeValid,
      dateNotFuture,
      canApprove: knownSource && hasSourceEvidence && priceRangeValid && dateNotFuture,
    };
  }

  async listRecords(status: string, limit: number, offset: number) {
    const counts = await this.db.query(`
      SELECT verification_status AS status, COUNT(*)::int AS count
      FROM market_prices
      GROUP BY verification_status
    `);

    const totalRows = await this.db.query(
      `SELECT COUNT(*)::int AS count
       FROM market_prices
       WHERE ($1::text = 'all' OR verification_status = $1)`,
      [status],
    );

    const rows = await this.db.query(
      `SELECT
         p.id,
         m.name AS market,
         m.district,
         m.state,
         c.name AS commodity,
         p.variety,
         p.grade,
         p.price_date::text AS "priceDate",
         p.min_price::text AS "minPrice",
         p.max_price::text AS "maxPrice",
         p.modal_price::text AS "modalPrice",
         p.price_unit AS "priceUnit",
         p.arrivals_quantity::text AS "arrivalsQuantity",
         p.arrivals_unit AS "arrivalsUnit",
         p.source_name AS "sourceName",
         p.source_record_id AS "sourceRecordId",
         p.source_url AS "sourceUrl",
         p.verification_status AS "verificationStatus",
         p.verified_at AS "verifiedAt",
         p.verified_by AS "verifiedBy",
         p.reviewed_at AS "reviewedAt",
         p.reviewed_by AS "reviewedBy",
         p.rejection_reason AS "rejectionReason",
         p.verification_note AS "verificationNote",
         (p.price_date <= CURRENT_DATE) AS "dateNotFuture"
       FROM market_prices p
       JOIN mandis m ON m.id = p.mandi_id
       JOIN commodities c ON c.id = p.commodity_id
       WHERE ($1::text = 'all' OR p.verification_status = $1)
       ORDER BY
         CASE p.verification_status WHEN 'pending' THEN 0 ELSE 1 END,
         p.price_date DESC,
         p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [status, limit, offset],
    );

    return {
      success: true,
      status,
      total: Number(totalRows[0]?.count ?? 0),
      limit,
      offset,
      counts: Object.fromEntries(
        counts.map((item: any) => [item.status, Number(item.count)]),
      ),
      records: rows.map((record: any) => ({
        ...record,
        automaticChecks: this.checks(record),
      })),
    };
  }

  private async lockRecord(manager: EntityManager, id: string) {
    const rows = await manager.query(
      `SELECT
         p.id,
         m.name AS market,
         m.district,
         c.name AS commodity,
         p.variety,
         p.grade,
         p.price_date::text AS "priceDate",
         p.min_price::text AS "minPrice",
         p.max_price::text AS "maxPrice",
         p.modal_price::text AS "modalPrice",
         p.price_unit AS "priceUnit",
         p.arrivals_quantity::text AS "arrivalsQuantity",
         p.arrivals_unit AS "arrivalsUnit",
         p.source_name AS "sourceName",
         p.source_record_id AS "sourceRecordId",
         p.source_url AS "sourceUrl",
         p.verification_status AS "verificationStatus",
         (p.price_date <= CURRENT_DATE) AS "dateNotFuture"
       FROM market_prices p
       JOIN mandis m ON m.id = p.mandi_id
       JOIN commodities c ON c.id = p.commodity_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [id],
    );

    if (!rows.length) throw new NotFoundException('Market price record not found.');
    if (rows[0].verificationStatus !== 'pending') {
      throw new ConflictException('Only pending records can be reviewed.');
    }
    return rows[0];
  }

  private snapshot(record: any) {
    return {
      id: record.id,
      market: record.market,
      district: record.district,
      commodity: record.commodity,
      variety: record.variety,
      grade: record.grade,
      priceDate: record.priceDate,
      minPrice: record.minPrice,
      maxPrice: record.maxPrice,
      modalPrice: record.modalPrice,
      priceUnit: record.priceUnit,
      arrivalsQuantity: record.arrivalsQuantity,
      arrivalsUnit: record.arrivalsUnit,
      sourceName: record.sourceName,
      sourceRecordId: record.sourceRecordId,
      sourceUrl: record.sourceUrl,
    };
  }

  async approve(
    id: string,
    email: string,
    evidenceReviewed: boolean,
    note: string | null,
  ) {
    if (evidenceReviewed !== true) {
      throw new BadRequestException(
        'You must confirm that you reviewed the original source evidence.',
      );
    }

    return this.db.transaction(async manager => {
      const record = await this.lockRecord(manager, id);
      const checks = this.checks(record);

      if (!checks.canApprove) {
        throw new BadRequestException({
          message: 'Automatic validation checks did not pass. This record cannot be approved.',
          checks,
        });
      }

      const updated = await manager.query(
        `UPDATE market_prices
         SET verification_status = 'verified',
             verified_at = NOW(),
             verified_by = $2,
             reviewed_at = NOW(),
             reviewed_by = $2,
             verification_note = $3,
             rejection_reason = NULL,
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'pending'
         RETURNING id, verification_status AS "verificationStatus",
                   verified_at AS "verifiedAt", verified_by AS "verifiedBy"`,
        [id, email, note],
      );

      if (!updated.length) {
        throw new ConflictException('Record was changed by another reviewer.');
      }

      await manager.query(
        `INSERT INTO market_price_verification_audit
           (market_price_id, action, previous_status, new_status,
            verifier_email, review_note, rejection_reason, record_snapshot)
         VALUES ($1, 'approved', 'pending', 'verified', $2, $3, NULL, $4::jsonb)`,
        [id, email, note, JSON.stringify(this.snapshot(record))],
      );

      return { success: true, action: 'approved', record: updated[0] };
    });
  }

  async reject(id: string, email: string, reason: string) {
    if (reason.trim().length < 5 || reason.trim().length > 1000) {
      throw new BadRequestException(
        'A rejection reason between 5 and 1000 characters is required.',
      );
    }

    return this.db.transaction(async manager => {
      const record = await this.lockRecord(manager, id);

      const updated = await manager.query(
        `UPDATE market_prices
         SET verification_status = 'rejected',
             verified_at = NULL,
             verified_by = NULL,
             reviewed_at = NOW(),
             reviewed_by = $2,
             rejection_reason = $3,
             verification_note = NULL,
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'pending'
         RETURNING id, verification_status AS "verificationStatus",
                   reviewed_at AS "reviewedAt", reviewed_by AS "reviewedBy",
                   rejection_reason AS "rejectionReason"`,
        [id, email, reason.trim()],
      );

      if (!updated.length) {
        throw new ConflictException('Record was changed by another reviewer.');
      }

      await manager.query(
        `INSERT INTO market_price_verification_audit
           (market_price_id, action, previous_status, new_status,
            verifier_email, review_note, rejection_reason, record_snapshot)
         VALUES ($1, 'rejected', 'pending', 'rejected', $2, NULL, $3, $4::jsonb)`,
        [id, email, reason.trim(), JSON.stringify(this.snapshot(record))],
      );

      return { success: true, action: 'rejected', record: updated[0] };
    });
  }

  async audit(id: string) {
    const rows = await this.db.query(
      `SELECT id, market_price_id AS "marketPriceId", action,
              previous_status AS "previousStatus",
              new_status AS "newStatus",
              verifier_email AS "verifierEmail",
              review_note AS "reviewNote",
              rejection_reason AS "rejectionReason",
              record_snapshot AS "recordSnapshot",
              created_at AS "createdAt"
       FROM market_price_verification_audit
       WHERE market_price_id = $1
       ORDER BY created_at DESC`,
      [id],
    );
    return { success: true, audit: rows };
  }
}
