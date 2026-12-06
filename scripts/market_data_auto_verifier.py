#!/usr/bin/env python3

import argparse
import hashlib
import json
import math
import re
import subprocess
import sys
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/market-intelligence"
POLICY = "AUTO-V1"
SYSTEM_ACTOR = "KRUSHIK_AI_SYSTEM"

AG_SOURCE = "AGMARKNET via data.gov.in"
KR_SOURCE = "KRAMA Karnataka"

AG_HOSTS = {"data.gov.in", "www.data.gov.in"}
KR_HOSTS = {"krama.karnataka.gov.in"}

MARKET_ALIASES = {
    "apmc thirthahalli": "Thirthahalli APMC",
    "shimoga apmc": "Shivamogga APMC",
}

KRAMA_MARKET_CODES = {
    "Thirthahalli APMC": "TIRTHAHALLI",
}


def canonical_json(value):
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )


def digest(value):
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def normalize(value):
    return str(value or "").strip().casefold()


def decimal_value(value):
    if value is None or str(value).strip() == "":
        raise ValueError("Missing price value")
    result = Decimal(str(value).replace(",", "").strip())
    if not result.is_finite():
        raise ValueError("Non-finite price")
    return result


def trusted_url(value, allowed_hosts, required_path):
    """Validate plain HTTPS and legacy Markdown-wrapped source URLs."""
    try:
        raw = str(value or "").strip()

        if raw.startswith("["):
            match = re.fullmatch(
                r"\\[(https://[^\\]]+)\\]\\((https://[^)]+)\\)",
                raw,
            )
            if not match:
                return False

            visible = urlparse(match.group(1))
            raw = match.group(2).replace(r"\\&", "&")
            parsed = urlparse(raw)

            if (
                visible.hostname not in allowed_hosts
                or visible.path != parsed.path
            ):
                return False
        else:
            parsed = urlparse(raw)

        return (
            parsed.scheme == "https"
            and parsed.hostname in allowed_hosts
            and parsed.port is None
            and parsed.username is None
            and parsed.password is None
            and required_path in parsed.path
        )
    except Exception:
        return False


def parse_date(value, fmt=None):
    if fmt:
        return datetime.strptime(str(value), fmt).date()
    return date.fromisoformat(str(value))


def parse_timestamp(value):
    result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("Timestamp has no timezone")
    return result


def run_psql(query, input_sql=None):
    command = [
        "psql", "-X", "-w", "-qAt",
        "-h", "127.0.0.1", "-p", "5432",
        "-U", "amithks", "-d", "krushik_ai",
        "-v", "ON_ERROR_STOP=1",
    ]
    if input_sql is None:
        command = command + ["-c", query]

    result = subprocess.run(
        command,
        input=input_sql,
        text=True,
        capture_output=True,
        timeout=30,
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "PostgreSQL command failed")
    return result.stdout.strip()


def load_database():
    query = r"""
SELECT COALESCE(json_agg(t), '[]'::json)::text
FROM (
  SELECT
    p.id::text AS id,
    p.source_name AS "sourceName",
    p.source_record_id AS "sourceRecordId",
    m.name AS market,
    m.district,
    m.state,
    c.name AS commodity,
    p.price_date::text AS "priceDate",
    p.variety,
    p.grade,
    p.min_price::text AS "minPrice",
    p.max_price::text AS "maxPrice",
    p.modal_price::text AS "modalPrice",
    p.source_url AS "sourceUrl",
    p.verification_status AS "verificationStatus"
  FROM market_prices p
  JOIN mandis m ON m.id = p.mandi_id
  JOIN commodities c ON c.id = p.commodity_id
  WHERE p.source_name IN (
    'AGMARKNET via data.gov.in',
    'KRAMA Karnataka'
  )
) t;
"""
    output = run_psql(query)
    return json.loads(output or "[]")


def resolve_market(raw, db_rows):
    raw_norm = normalize(raw)
    if raw_norm in MARKET_ALIASES:
        return MARKET_ALIASES[raw_norm]

    names = {row["market"] for row in db_rows}
    exact = [name for name in names if normalize(name) == raw_norm]
    if len(exact) == 1:
        return exact[0]

    def without_apmc(value):
        return re.sub(r"\bapmc\b", "", normalize(value)).strip()

    matches = [
        name for name in names
        if without_apmc(name) == without_apmc(raw)
    ]
    return matches[0] if len(matches) == 1 else None


def resolve_commodity(raw, db_rows):
    names = {row["commodity"] for row in db_rows}
    raw_norm = normalize(raw)

    exact = [name for name in names if normalize(name) == raw_norm]
    if len(exact) == 1:
        return exact[0]

    # Official datasets often append explanatory text in parentheses:
    # Arecanut(Betelnut/Supari), Paddy(Common), Ginger(Dry), etc.
    stripped = normalize(re.sub(r"\s*\([^)]*\)", "", str(raw or "")))
    matches = [name for name in names if normalize(name) == stripped]
    return matches[0] if len(matches) == 1 else None


def price_checks(minimum, maximum, modal):
    try:
        low = decimal_value(minimum)
        high = decimal_value(maximum)
        mode = decimal_value(modal)
        return (
            low >= 0
            and high > 0
            and low <= mode <= high
        )
    except (ValueError, InvalidOperation):
        return False


def make_candidate(
    source, source_id, market, district, state, commodity, price_date,
    variety, grade, minimum, maximum, modal, source_url,
    evidence, checks,
):
    return {
        "source": source,
        "sourceId": source_id,
        "market": market,
        "district": district,
        "state": state,
        "commodity": commodity,
        "priceDate": price_date.isoformat(),
        "variety": variety,
        "grade": grade,
        "minPrice": decimal_value(minimum),
        "maxPrice": decimal_value(maximum),
        "modalPrice": decimal_value(modal),
        "sourceUrl": source_url,
        "evidence": evidence,
        "evidenceHash": digest(evidence),
        "checks": checks,
    }


def load_agmarknet(db_rows, errors):
    path = DATA / "market_records.jsonl"
    if not path.exists():
        errors.append("AGMARKNET source snapshot is missing.")
        return []

    candidates = []

    for number, line in enumerate(path.read_text().splitlines(), 1):
        if not line.strip():
            continue

        try:
            outer = json.loads(line)
            record = dict(outer.get("record") or {})

            source = outer.get("source", AG_SOURCE)
            catalog = outer.get("source_catalog")
            collected_at = outer.get("collected_at")

            # This mirrors the exact source-ID generation in the importer.
            record["_source"] = source
            record["_catalog"] = catalog
            record["_collected_at"] = collected_at
            # Match the original importer serialization exactly.
            source_id = hashlib.sha256(
                json.dumps(record, sort_keys=True, ensure_ascii=False)
                .encode("utf-8")
            ).hexdigest()

            market = resolve_market(record.get("market"), db_rows)
            commodity = resolve_commodity(record.get("commodity"), db_rows)
            price_date = parse_date(
                record.get("arrival_date"), "%d/%m/%Y"
            )
            timestamp = parse_timestamp(collected_at)

            matching_market = next(
                (
                    row for row in db_rows
                    if row["market"] == market
                    and row["commodity"] == commodity
                ),
                None,
            )

            source_ok = (
                source == AG_SOURCE
                and trusted_url(catalog, AG_HOSTS, "/catalog/")
            )
            mapped_ok = market is not None and commodity is not None
            date_ok = price_date <= date.today()
            timestamp_ok = timestamp.date() <= date.today()
            prices_ok = price_checks(
                record.get("min_price"),
                record.get("max_price"),
                record.get("modal_price"),
            )
            collector_ok = outer.get("price_validated") is True
            geography_ok = (
                matching_market is not None
                and normalize(record.get("state")) == normalize(matching_market["state"])
                and normalize(record.get("district")) == normalize(matching_market["district"])
            )

            checks = {
                "trustedSource": source_ok,
                "sourceRecordFingerprint": True,
                "sourceSnapshotPresent": True,
                "collectorPriceValidation": collector_ok,
                "marketAndCommodityMapped": mapped_ok,
                "marketGeographyMatches": geography_ok,
                "dateNotFuture": date_ok and timestamp_ok,
                "priceRangeConsistent": prices_ok,
            }

            evidence = {
                "collector": "AGMARKNET",
                "source": source,
                "sourceCatalog": catalog,
                "collectedAt": collected_at,
                "priceValidated": outer.get("price_validated"),
                "rawRecord": outer.get("record"),
                "sourceRecordId": source_id,
            }

            if not all(checks.values()):
                errors.append(
                    f"AGMARKNET line {number}: failed checks "
                    + ", ".join(key for key, value in checks.items() if not value)
                )
                continue

            candidates.append(make_candidate(
                source,
                source_id,
                market,
                matching_market["district"],
                matching_market["state"],
                commodity,
                price_date,
                record.get("variety"),
                record.get("grade"),
                record.get("min_price"),
                record.get("max_price"),
                record.get("modal_price"),
                catalog,
                evidence,
                checks,
            ))

        except Exception as exc:
            errors.append(f"AGMARKNET line {number}: {exc}")

    return candidates


def load_krama(db_rows, errors):
    archive = DATA / "krama/source_snapshots.jsonl"
    latest = DATA / "krama/latest_records.json"
    records_by_id = {}

    if archive.exists():
        for line_number, line in enumerate(
            archive.read_text().splitlines(), 1
        ):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
                source_id = record.get("source_id")
                if not source_id:
                    errors.append(
                        f"KRAMA archive line {line_number}: missing source ID."
                    )
                    continue
                # The latest occurrence wins. A changed source payload with
                # the same fingerprint will then fail database reconciliation.
                records_by_id[source_id] = record
            except Exception as exc:
                errors.append(
                    f"KRAMA archive line {line_number}: {exc}"
                )

    elif latest.exists():
        try:
            for record in json.loads(latest.read_text()):
                source_id = record.get("source_id")
                if source_id:
                    records_by_id[source_id] = record
                else:
                    errors.append("KRAMA latest snapshot has a missing source ID.")
        except Exception as exc:
            errors.append(f"KRAMA latest snapshot could not be read: {exc}")
    else:
        errors.append("KRAMA source snapshot archive is missing.")
        return []

    records = list(records_by_id.values())
    candidates = []

    for number, record in enumerate(records, 1):
        try:
            source = record.get("source")
            market = resolve_market(record.get("market"), db_rows)
            commodity = resolve_commodity(record.get("commodity"), db_rows)

            if market not in KRAMA_MARKET_CODES:
                errors.append(
                    f"KRAMA record {number}: market code mapping is not registered."
                )
                continue

            market_code = KRAMA_MARKET_CODES[market]
            variety = str(record["variety"]).strip()
            price_date = parse_date(record["date"])
            observed_at = parse_timestamp(record["observed_at"])
            source_url = record.get("source_url")
            supplied_id = record.get("source_id")

            source_key = "|".join([
                source,
                market_code,
                str(record["commodity"]),
                price_date.isoformat(),
                variety.lower(),
            ])
            computed_id = "KRAMA-" + hashlib.sha256(
                source_key.encode("utf-8")
            ).hexdigest()[:40]

            matching_market = next(
                (
                    row for row in db_rows
                    if row["market"] == market
                    and row["commodity"] == commodity
                ),
                None,
            )

            source_ok = (
                source == KR_SOURCE
                and trusted_url(
                    source_url, KR_HOSTS, "/MainPage/DailyMrktPriceRep2"
                )
            )
            fingerprint_ok = supplied_id == computed_id
            mapped_ok = market is not None and commodity is not None
            geography_ok = (
                matching_market is not None
                and normalize(matching_market["state"]) == "karnataka"
            )
            date_ok = (
                price_date <= date.today()
                and observed_at.date() <= date.today()
            )
            prices_ok = price_checks(
                record.get("min"),
                record.get("max"),
                record.get("modal"),
            )

            checks = {
                "trustedSource": source_ok,
                "sourceRecordFingerprint": fingerprint_ok,
                "sourceSnapshotPresent": True,
                "marketAndCommodityMapped": mapped_ok,
                "marketGeographyMatches": geography_ok,
                "dateNotFuture": date_ok,
                "priceRangeConsistent": prices_ok,
            }

            evidence = {
                "collector": "KRAMA Karnataka",
                "source": source,
                "sourceUrl": source_url,
                "observedAt": record.get("observed_at"),
                "rawRecord": record,
                "sourceRecordId": supplied_id,
            }

            if not all(checks.values()):
                errors.append(
                    f"KRAMA record {number}: failed checks "
                    + ", ".join(
                        key for key, value in checks.items() if not value
                    )
                )
                continue

            candidates.append(make_candidate(
                source,
                supplied_id,
                market,
                matching_market["district"],
                matching_market["state"],
                commodity,
                price_date,
                variety,
                None,
                record.get("min"),
                record.get("max"),
                record.get("modal"),
                source_url,
                evidence,
                checks,
            ))

        except Exception as exc:
            errors.append(f"KRAMA record {number}: {exc}")

    return candidates


def compare_candidate(candidate, row):
    fields = [
        ("source", candidate["source"], row["sourceName"]),
        ("market", candidate["market"], row["market"]),
        ("commodity", candidate["commodity"], row["commodity"]),
        ("district", candidate["district"], row["district"]),
        ("state", candidate["state"], row["state"]),
        ("price date", candidate["priceDate"], row["priceDate"]),
        ("variety", candidate["variety"], row["variety"]),
        ("grade", candidate["grade"], row["grade"]),
        ("source URL", candidate["sourceUrl"], row["sourceUrl"]),
    ]

    differences = []
    for label, expected, actual in fields:
        if normalize(expected) != normalize(actual):
            differences.append(label)

    for label, key, actual in [
        ("minimum price", "minPrice", row["minPrice"]),
        ("maximum price", "maxPrice", row["maxPrice"]),
        ("modal price", "modalPrice", row["modalPrice"]),
    ]:
        try:
            if candidate[key] != decimal_value(actual):
                differences.append(label)
        except Exception:
            differences.append(label)

    return differences


def sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def apply_candidates(candidates):
    backups = ROOT / "backups"
    backups.mkdir(exist_ok=True)

    stamp = datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%Y%m%d_%H%M%S")
    backup = backups / f"krushik_ai_before_auto_verification_{stamp}.sql"

    dump = subprocess.run(
        [
            "pg_dump", "-w", "-h", "127.0.0.1", "-p", "5432",
            "-U", "amithks", "-d", "krushik_ai",
            "--no-owner", "--no-acl",
        ],
        capture_output=True,
    )
    if dump.returncode or len(dump.stdout) < 1000:
        raise RuntimeError("Database backup failed; no verification changes made.")

    backup.write_bytes(dump.stdout)
    print("Database backup:", backup)

    values = []
    for item in candidates:
        checks = dict(item["checks"])
        snapshot = {
            "policy": POLICY,
            "evidenceHash": item["evidenceHash"],
            "sourceEvidence": item["evidence"],
            "automaticChecks": checks,
        }
        values.append(
            "("
            + ", ".join([
                sql_literal(item["id"]) + "::uuid",
                sql_literal(item["evidenceHash"]),
                sql_literal(canonical_json(checks)) + "::jsonb",
                sql_literal(canonical_json(snapshot)) + "::jsonb",
            ])
            + ")"
        )

    sql = f"""
BEGIN;

CREATE TEMP TABLE auto_verification_stage (
  id UUID PRIMARY KEY,
  evidence_hash CHAR(64) NOT NULL,
  checks JSONB NOT NULL,
  snapshot JSONB NOT NULL
) ON COMMIT DROP;

INSERT INTO auto_verification_stage
  (id, evidence_hash, checks, snapshot)
VALUES
  {", ".join(values)};

WITH changed AS (
  UPDATE market_prices p
  SET verification_status = 'verified',
      verified_at = NOW(),
      verified_by = '{SYSTEM_ACTOR}',
      verification_method = 'official_source_snapshot_reconciliation',
      verification_policy_version = '{POLICY}',
      verification_evidence_hash = s.evidence_hash,
      verification_checks = s.checks,
      verification_note =
        'Automatically verified by KRUSHIK AI policy {POLICY} after exact reconciliation with the saved official-source collector snapshot.',
      updated_at = NOW()
  FROM auto_verification_stage s
  WHERE p.id = s.id
    AND p.verification_status = 'pending'
  RETURNING p.id
)
INSERT INTO market_price_verification_audit (
  market_price_id,
  action,
  previous_status,
  new_status,
  verifier_email,
  review_note,
  rejection_reason,
  record_snapshot,
  actor_type,
  verification_method,
  verification_policy_version,
  verification_evidence_hash
)
SELECT
  s.id,
  'auto_verified',
  'pending',
  'verified',
  '{SYSTEM_ACTOR}',
  'Automatic source snapshot reconciliation passed under policy {POLICY}.',
  NULL,
  s.snapshot,
  'system',
  'official_source_snapshot_reconciliation',
  '{POLICY}',
  s.evidence_hash
FROM auto_verification_stage s
JOIN changed c ON c.id = s.id;

COMMIT;
"""

    run_psql("", input_sql=sql)


def main():
    parser = argparse.ArgumentParser(
        description="KRUSHIK AI automatic source verification engine"
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Apply verification after all strict reconciliation checks pass.",
    )
    args = parser.parse_args()

    errors = []
    database = load_database()

    if not database:
        sys.exit("No AGMARKNET/KRAMA database rows found.")

    candidates = []
    candidates.extend(load_agmarknet(database, errors))
    candidates.extend(load_krama(database, errors))

    candidate_keys = [
        (item["source"], item["sourceId"]) for item in candidates
    ]
    if len(candidate_keys) != len(set(candidate_keys)):
        errors.append("Duplicate source IDs exist in the collector snapshots.")

    db_by_key = {}
    for row in database:
        key = (row["sourceName"], row["sourceRecordId"])
        if key in db_by_key:
            errors.append(f"Duplicate database source ID: {key[1]}")
        db_by_key[key] = row

    matched = []
    missing = []

    for item in candidates:
        key = (item["source"], item["sourceId"])
        row = db_by_key.get(key)

        if row is None:
            missing.append(key)
            errors.append(f"Source snapshot has no database match: {key[1]}")
            continue

        differences = compare_candidate(item, row)
        if differences:
            errors.append(
                f"Database mismatch {key[1]}: {', '.join(differences)}"
            )
            continue

        if row["verificationStatus"] not in ("pending", "verified"):
            errors.append(
                f"Record {key[1]} is {row['verificationStatus']}; not eligible for auto-verification."
            )
            continue

        item["id"] = row["id"]
        matched.append((item, row))

    candidate_db_keys = set(candidate_keys)
    db_only = [
        row for key, row in db_by_key.items()
        if key not in candidate_db_keys
    ]
    if db_only:
        errors.append(
            f"{len(db_only)} database records have no corresponding current source snapshot."
        )

    pending = [
        item for item, row in matched
        if row["verificationStatus"] == "pending"
    ]
    already_verified = [
        item for item, row in matched
        if row["verificationStatus"] == "verified"
    ]

    print("\\n========== AUTO-VERIFICATION DRY RUN ==========")
    print("Policy version:", POLICY)
    print("Trusted sources:", AG_SOURCE, "|", KR_SOURCE)
    print("Database source records:", len(database))
    print("Collector snapshots matched:", len(matched))
    print("Eligible pending records:", len(pending))
    print("Already verified records:", len(already_verified))
    print("Exceptions:", len(errors))

    by_source = {}
    for item, row in matched:
        name = item["source"]
        by_source.setdefault(name, {"matched": 0, "pending": 0})
        by_source[name]["matched"] += 1
        if row["verificationStatus"] == "pending":
            by_source[name]["pending"] += 1

    for source, counts in sorted(by_source.items()):
        print(
            f"  {source}: {counts['matched']} matched, "
            f"{counts['pending']} eligible pending"
        )

    for error in errors:
        print("  EXCEPTION:", error)

    # Strict initial mode: do not apply if any snapshot/database mismatch exists.
    if errors or len(matched) != len(database):
        print("\\nRESULT: REVIEW REQUIRED.")
        print("No verification statuses were changed.")
        sys.exit(2)

    print("\\nRESULT: PASS.")
    print("All database source records matched trusted collector snapshots.")
    print("All eligible records passed the automatic verification policy.")

    if not args.apply:
        print("DRY RUN ONLY: No database records were modified.")
        print("To apply after reviewing this report, use --apply.")
        return

    if not pending:
        print("No pending records require verification.")
        return

    apply_candidates([item for item, row in matched
                      if row["verificationStatus"] == "pending"])

    print("\\nAUTO-VERIFICATION APPLIED.")
    print("Records newly verified:", len(pending))
    print("System actor:", SYSTEM_ACTOR)
    print("Audit action: auto_verified")
    print("Policy:", POLICY)


if __name__ == "__main__":
    main()
