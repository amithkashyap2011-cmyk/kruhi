import os, sys, json, hashlib, subprocess, importlib.util
from pathlib import Path
from datetime import datetime, date
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/market-intelligence"
LOG = DATA / "daily_collection.log"
SECRET_FILE = Path.home() / ".config/krushik-ai/data_gov_in_api_key"
TZ = ZoneInfo("Asia/Kolkata")

def log(msg):
    line = f"[{datetime.now(TZ).isoformat(timespec='seconds')}] {msg}"
    print(line, flush=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(line + "\n")

def read_env_key():
    if not SECRET_FILE.is_file():
        return ""
    return SECRET_FILE.read_text().strip()

def sql_literal(v):
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"




def run_auto_verification():
    """Run AUTO-V1; exceptions remain pending and are logged."""
    verifier = ROOT / "scripts/market_data_auto_verifier.py"
    try:
        result = subprocess.run(
            [sys.executable, str(verifier), "--apply"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=240,
        )
        for line in (result.stdout or "").splitlines():
            log("AUTO-V1: " + line)

        if result.returncode != 0:
            log(
                "AUTO-V1 HELD: records remain pending. "
                + (result.stderr or "")[-1200:]
            )
            return False

        log("AUTO-V1 completed successfully.")
        return True
    except Exception as exc:
        log("AUTO-V1 unavailable; eligible records remain pending: " + str(exc))
        return False


def write_source_health(stats, collection_status, error=None):
    """Persist source health without changing market-price records."""
    import json

    now = datetime.now(TZ)
    query = """
    SELECT COALESCE(MAX(price_date)::text, ''),
           COUNT(*)
    FROM market_prices
    WHERE source_name = 'AGMARKNET via data.gov.in';
    """
    db_status = "ok"
    latest_date = ""
    db_count = None
    age_days = None

    try:
        result = subprocess.run(
            ["psql", "-X", "-w", "-h", "127.0.0.1", "-p", "5432",
             "-U", "amithks", "-d", "krushik_ai", "-At", "-F", "|",
             "-c", query],
            capture_output=True, text=True, timeout=20
        )
        if result.returncode:
            raise RuntimeError(result.stderr[-500:])
        fields = result.stdout.strip().split("|")
        latest_date = fields[0] if fields else ""
        db_count = int(fields[1]) if len(fields) > 1 else 0
        if latest_date:
            age_days = (now.date() - date.fromisoformat(latest_date)).days
    except Exception as exc:
        db_status = "error"
        error = (str(error) + "; " if error else "") + "Database health query: " + str(exc)

    if collection_status == "api_error":
        overall = "API_ERROR"
    elif db_status != "ok":
        overall = "DATABASE_HEALTH_CHECK_ERROR"
    elif not latest_date:
        overall = "NO_LOCAL_PRICE_HISTORY"
    elif age_days is not None and age_days > 2:
        overall = "STALE_LOCAL_PRICE_DATA"
    elif stats.get("local_matches", 0) == 0:
        overall = "SOURCE_HAS_NO_LOCAL_MATCHES"
    elif stats.get("new_records", 0) == 0:
        overall = "NO_NEW_LOCAL_RECORDS"
    else:
        overall = "SOURCE_DATA_UPDATED"

    report = {
        "checked_at": now.isoformat(timespec="seconds"),
        "overall_status": overall,
        "collection_status": collection_status,
        "api_records_fetched": stats.get("fetched", 0),
        "local_market_matches": stats.get("local_matches", 0),
        "new_local_records": stats.get("new_records", 0),
        "database_status": db_status,
        "database_record_count": db_count,
        "last_local_price_date": latest_date or None,
        "local_price_age_days": age_days,
        "stale_threshold_days": 2,
        "error": error,
    }

    DATA.mkdir(parents=True, exist_ok=True)
    latest_file = DATA / "source_health.json"
    history_file = DATA / "source_health_history.jsonl"

    latest_file.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8"
    )
    with history_file.open("a", encoding="utf-8") as f:
        f.write(json.dumps(report, ensure_ascii=False) + "\n")

    log("SOURCE HEALTH: " + overall)
    log("Source-health report saved: " + latest_file.name)


def main():
    key = read_env_key()
    if not key:
        raise RuntimeError("Secure AGMARKNET API key file is missing or empty")

    collector_path = ROOT / "scripts/overnight_market_intelligence.py"
    spec = importlib.util.spec_from_file_location("krushik_collector", collector_path)
    collector = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = collector
    spec.loader.exec_module(collector)
    collector.API_KEY = key

    log("Daily AGMARKNET collection started.")
    seen = collector.load_seen()
    try:
        stats = collector.collect_cycle(seen)
    except Exception as exc:
        write_source_health({}, "api_error", str(exc))
        raise

    write_source_health(stats, "success")

    if (
        stats.get("fetched", 0) == 0
        or stats.get("local_matches", 0) == 0
        or stats.get("new_records", 0) == 0
    ):
        log("No new local market records; database unchanged.")
        log("Retrying AUTO-V1 against archived source snapshots.")
        run_auto_verification()
        return

    source_file = DATA / "market_records.jsonl"
    if not source_file.exists():
        raise RuntimeError("Collector did not create market_records.jsonl")

    market_map = {
        "shikaripura apmc": "Shikaripura APMC",
        "sagar apmc": "Sagar APMC",
        "apmc thirthahalli": "Thirthahalli APMC",
        "shimoga apmc": "Shivamogga APMC",
    }
    commodity_map = {
        "arecanut(betelnut/supari)": "Arecanut",
        "paddy(common)": "Paddy",
        "ginger(dry)": "Ginger",
        "ginger(green)": "Ginger",
        "maize": "Maize",
        "black pepper": "Black Pepper",
    }

    rows, skipped, invalid = [], 0, 0
    for line in source_file.read_text().splitlines():
        if not line.strip():
            continue
        outer = json.loads(line)
        r = dict(outer.get("record") or {})
        r["_source"] = outer.get("source", "AGMARKNET via data.gov.in")
        r["_catalog"] = outer.get("source_catalog")
        r["_collected_at"] = outer.get("collected_at")

        norm = lambda x: str(x or "").strip().lower()
        market = market_map.get(norm(r.get("market")))
        commodity = commodity_map.get(norm(r.get("commodity")))
        if not market or not commodity:
            skipped += 1
            continue

        try:
            date = datetime.strptime(str(r["arrival_date"]), "%d/%m/%Y").date()
            minimum = float(str(r["min_price"]).replace(",", ""))
            maximum = float(str(r["max_price"]).replace(",", ""))
            modal = float(str(r["modal_price"]).replace(",", ""))
            if not (0 <= minimum <= modal <= maximum):
                raise ValueError("Invalid price range")
            collected = r.get("_collected_at")
            if collected:
                datetime.fromisoformat(collected)
        except Exception:
            invalid += 1
            continue

        canonical = json.dumps(r, sort_keys=True, ensure_ascii=False)
        source_id = hashlib.sha256(canonical.encode()).hexdigest()
        observed = (
            sql_literal(collected) + "::timestamptz"
            if collected else "now()"
        )
        rows.append("(" + ", ".join([
            sql_literal(source_id),
            sql_literal(market),
            sql_literal(commodity),
            sql_literal(date.isoformat()) + "::date",
            str(minimum), str(maximum), str(modal),
            sql_literal(r.get("variety")),
            sql_literal(r.get("grade")),
            sql_literal(r.get("_source")),
            sql_literal(r.get("_catalog")),
            observed,
        ]) + ")")

    log(f"Validated source rows={len(rows)}; unmapped={skipped}; invalid={invalid}")

    if not rows:
        log("No mapped, valid records to import. Collection finished.")
        run_auto_verification()
        return

    # Back up PostgreSQL before attempting the import.
    backups = ROOT / "backups"
    backups.mkdir(exist_ok=True)
    backup_file = backups / (
        "krushik_ai_daily_" + datetime.now().strftime("%Y%m%d_%H%M%S") + ".sql"
    )
    dump = subprocess.run(
        ["pg_dump", "-w", "-h", "127.0.0.1", "-p", "5432",
         "-U", "amithks", "-d", "krushik_ai", "--no-owner", "--no-acl"],
        capture_output=True
    )
    if dump.returncode or len(dump.stdout) < 1000:
        raise RuntimeError(
            "Database backup failed; import cancelled. " +
            dump.stderr.decode(errors="replace")[-1500:]
        )
    backup_file.write_bytes(dump.stdout)
    log(f"Database backup created: {backup_file.name}")

    sql = """
BEGIN;
CREATE TEMP TABLE daily_import_stage (
  source_record_id varchar(255),
  market_name varchar(255),
  commodity_name varchar(255),
  price_date date,
  min_price numeric,
  max_price numeric,
  modal_price numeric,
  variety varchar(150),
  grade varchar(100),
  source_name varchar(255),
  source_url text,
  observed_at timestamptz
) ON COMMIT DROP;
INSERT INTO daily_import_stage VALUES
""" + ",\n".join(rows) + """;
DO $$
DECLARE unmatched integer;
BEGIN
  SELECT count(*) INTO unmatched
  FROM daily_import_stage s
  LEFT JOIN mandis m ON lower(m.name)=lower(s.market_name) AND m.is_active=true
  LEFT JOIN commodities c ON lower(c.name)=lower(s.commodity_name)
  WHERE m.id IS NULL OR c.id IS NULL;
  IF unmatched > 0 THEN
    RAISE EXCEPTION 'Import cancelled: % rows have unmatched references', unmatched;
  END IF;
END $$;
INSERT INTO market_prices (
  mandi_id, commodity_id, price_date, min_price, max_price, modal_price,
  price_unit, variety, grade, source_name, source_record_id, source_url,
  verification_status, observed_at
)
SELECT m.id, c.id, s.price_date, s.min_price, s.max_price, s.modal_price,
       NULL, s.variety, s.grade, s.source_name, s.source_record_id,
       s.source_url, 'pending', s.observed_at
FROM daily_import_stage s
JOIN mandis m ON lower(m.name)=lower(s.market_name) AND m.is_active=true
JOIN commodities c ON lower(c.name)=lower(s.commodity_name)
ON CONFLICT (source_record_id) WHERE source_record_id IS NOT NULL DO NOTHING;
COMMIT;
"""
    p = subprocess.run(
        ["psql", "-X", "-w", "-h", "127.0.0.1", "-p", "5432",
         "-U", "amithks", "-d", "krushik_ai",
         "-v", "ON_ERROR_STOP=1", "-q"],
        input=sql, text=True, capture_output=True
    )
    if p.returncode:
        raise RuntimeError("PostgreSQL import failed: " + p.stderr[-2000:])

    count_sql = """
SELECT count(*) FROM market_prices
WHERE source_name = 'AGMARKNET via data.gov.in';
"""
    count = subprocess.run(
        ["psql", "-X", "-w", "-h", "127.0.0.1", "-p", "5432",
         "-U", "amithks", "-d", "krushik_ai", "-At", "-c", count_sql],
        capture_output=True, text=True
    )
    if count.returncode:
        raise RuntimeError("Import ran, but post-import verification failed.")
    log("PostgreSQL AGMARKNET row count=" + count.stdout.strip())
    log("Daily collection and database import completed successfully.")
    log("Starting AUTO-V1 after successful PostgreSQL commit.")
    run_auto_verification()

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log("FAILED: " + str(e))
        sys.exit(1)
