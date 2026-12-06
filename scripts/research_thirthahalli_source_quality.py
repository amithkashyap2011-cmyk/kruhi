from pathlib import Path
from datetime import datetime, timezone
import json
import hashlib
import pandas as pd

ROOT = Path.cwd()

OFFICIAL_FILE = ROOT / (
    "data/market-intelligence/research/thirthahalli-daily-dispersion/"
    "api-feed-tests/thirthahalli_arecanut_20261206T021737Z.json"
)

PARQUET_DIR = ROOT / (
    "data/market-intelligence/source-datasets/"
    "mandi-india-daily-prices-2001-2026/data/mandi_daily_by_year"
)

CEDA_FILES = [
    ROOT / (
        "data/market-intelligence/research/thirthahalli-daily-dispersion/"
        "ceda/ceda_prices_market_3976_20261206T023730Z.json"
    ),
    ROOT / (
        "data/market-intelligence/research/thirthahalli-daily-dispersion/"
        "ceda/ceda_prices_market_4114_20261206T023731Z.json"
    ),
]

OUT_DIR = ROOT / (
    "data/market-intelligence/research/thirthahalli-daily-dispersion/"
    "source-quality"
)

OUT_DIR.mkdir(parents=True, exist_ok=True)


def sha256_file(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def numeric(value):
    return pd.to_numeric(value, errors="coerce")


def price_validation(df):
    if not all(c in df.columns for c in ["min", "modal", "max"]):
        return {"available": False}

    valid = df[["min", "modal", "max"]].notna().all(axis=1)
    positive = (
        (df["min"] > 0) &
        (df["modal"] > 0) &
        (df["max"] > 0)
    )
    ordering_bad = (
        (df["min"] > df["modal"]) |
        (df["modal"] > df["max"])
    )

    return {
        "rows_with_all_three_prices": int(valid.sum()),
        "non_positive_price_rows": int((~positive).sum()),
        "min_modal_max_order_violations": int(ordering_bad.sum()),
    }


def frame_summary(df, source, date_col="date"):
    dates = pd.to_datetime(df[date_col], errors="coerce")
    valid_dates = dates.dropna()

    result = {
        "source": source,
        "records": int(len(df)),
        "invalid_dates": int(dates.isna().sum()),
        "unique_dates": int(valid_dates.dt.date.nunique()),
        "first_date": (
            str(valid_dates.min().date()) if len(valid_dates) else None
        ),
        "last_date": (
            str(valid_dates.max().date()) if len(valid_dates) else None
        ),
        "exact_duplicate_rows": int(df.duplicated().sum()),
    }

    if "variety" in df.columns:
        result["variety_counts"] = {
            str(k): int(v)
            for k, v in df["variety"].fillna("Unknown").value_counts().items()
        }

    if "grade" in df.columns:
        result["grade_counts"] = {
            str(k): int(v)
            for k, v in df["grade"].fillna("Unknown").value_counts().items()
        }

    result["price_validation"] = price_validation(df)
    return result


def load_official():
    if not OFFICIAL_FILE.exists():
        raise FileNotFoundError(OFFICIAL_FILE)

    root = json.loads(OFFICIAL_FILE.read_text())
    records = []

    for page in root.get("pages", []):
        payload = page.get("payload", {})
        records.extend(payload.get("records", []))

    df = pd.DataFrame(records)

    rename = {
        "Arrival_Date": "date",
        "Variety": "variety",
        "Grade": "grade",
        "Min_Price": "min",
        "Modal_Price": "modal",
        "Max_Price": "max",
        "Market": "market",
        "Commodity": "commodity",
        "State": "state",
        "District": "district",
    }
    df = df.rename(columns=rename)

    df["date"] = pd.to_datetime(
        df["date"], format="%d/%m/%Y", errors="coerce"
    )

    for col in ["min", "modal", "max"]:
        df[col] = numeric(df[col])

    return df, {
        "reported_total": root.get("reported_total"),
        "records_retrieved": root.get("records_retrieved"),
        "pages_retrieved": root.get("pages_retrieved"),
        "api_updated_date": root.get("api_updated_date"),
        "archive_sha256": sha256_file(OFFICIAL_FILE),
    }


def load_parquet():
    frames = []
    files_found = []

    for year in range(2023, 2027):
        path = PARQUET_DIR / f"mandi_daily_{year}.parquet"

        if not path.exists():
            continue

        files_found.append(path.name)
        df = pd.read_parquet(path)

        required = {
            "State", "District", "Market", "Commodity",
            "Variety", "Grade", "Arrival_Date",
            "Min_Price", "Max_Price", "Modal_Price",
        }

        missing = required - set(df.columns)
        if missing:
            print(f"Skipping {path.name}; missing columns: {sorted(missing)}")
            continue

        mask = (
            df["State"].astype(str).str.contains("karnataka", case=False, na=False)
            & df["District"].astype(str).str.contains(
                "shimoga|shivamogga", case=False, na=False
            )
            & df["Market"].astype(str).str.contains(
                "theertahalli", case=False, na=False
            )
            & df["Commodity"].astype(str).str.contains(
                "arecanut", case=False, na=False
            )
        )

        part = df.loc[mask].copy()
        part = part.rename(columns={
            "Arrival_Date": "date",
            "Variety": "variety",
            "Grade": "grade",
            "Min_Price": "min",
            "Modal_Price": "modal",
            "Max_Price": "max",
            "Market": "market",
            "Commodity": "commodity",
            "State": "state",
            "District": "district",
        })

        part["date"] = pd.to_datetime(part["date"], errors="coerce")
        for col in ["min", "modal", "max"]:
            part[col] = numeric(part[col])

        part["source_file"] = path.name
        frames.append(part)

    if frames:
        return pd.concat(frames, ignore_index=True), files_found

    return pd.DataFrame(), files_found


def find_ceda_records(obj):
    """Find CEDA records under the known output.data wrapper."""
    if isinstance(obj, dict):
        output = obj.get("output")
        if isinstance(output, dict) and isinstance(output.get("data"), list):
            return output["data"]

        # Fallback for a direct data-list response.
        if isinstance(obj.get("data"), list):
            return obj["data"]

    return []


def load_ceda():
    frames = []
    source_details = []

    for path in CEDA_FILES:
        if not path.exists():
            source_details.append({
                "file": path.name,
                "status": "missing",
            })
            continue

        root = json.loads(path.read_text())
        records = find_ceda_records(root)
        df = pd.DataFrame(records)

        if not df.empty:
            rename = {
                "date": "date",
                "min_price": "min",
                "modal_price": "modal",
                "max_price": "max",
                "market_id": "market_id",
            }
            df = df.rename(columns=rename)
            df["date"] = pd.to_datetime(df["date"], errors="coerce")

            for col in ["min", "modal", "max"]:
                if col in df.columns:
                    df[col] = numeric(df[col])

            df["source_file"] = path.name
            frames.append(df)

        source_details.append({
            "file": path.name,
            "records_extracted": len(records),
            "sha256": sha256_file(path),
        })

    combined = (
        pd.concat(frames, ignore_index=True)
        if frames else pd.DataFrame()
    )

    return combined, source_details


def monthly_counts(df, source):
    if df.empty or "date" not in df.columns:
        return []

    temp = df.copy()
    temp["date"] = pd.to_datetime(temp["date"], errors="coerce")
    temp = temp.dropna(subset=["date"])
    temp["month"] = temp["date"].dt.strftime("%Y-%m")

    group_cols = ["month"]
    if "variety" in temp.columns:
        group_cols.append("variety")
    if "grade" in temp.columns:
        group_cols.append("grade")

    grouped = temp.groupby(group_cols, dropna=False).size().reset_index(name="records")
    grouped.insert(0, "source", source)
    return grouped.to_dict(orient="records")


# -------------------- LOAD SOURCES --------------------

official, official_meta = load_official()
parquet, parquet_files = load_parquet()
ceda, ceda_meta = load_ceda()

official_summary = frame_summary(official, "official_agmarknet")
parquet_summary = frame_summary(parquet, "historical_parquet")
ceda_summary = frame_summary(ceda, "ceda_market_level")

# -------------------- SOURCE-SPECIFIC CHECKS --------------------

official_duplicates = int(official.duplicated().sum())
parquet_duplicates = int(parquet.duplicated().sum())
ceda_duplicates = int(ceda.duplicated().sum())

official_unique_dates = set(
    pd.to_datetime(official["date"], errors="coerce").dropna().dt.date
)
parquet_unique_dates = set(
    pd.to_datetime(parquet["date"], errors="coerce").dropna().dt.date
)
ceda_unique_dates = set(
    pd.to_datetime(ceda["date"], errors="coerce").dropna().dt.date
) if not ceda.empty else set()

report = {
    "report_title": "Thirthahalli Arecanut Source Quality and Coverage",
    "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    "research_only": True,
    "production_files_modified": False,
    "sources": {
        "official_agmarknet": {
            **official_summary,
            "metadata": official_meta,
            "duplicate_rows": official_duplicates,
        },
        "historical_parquet": {
            **parquet_summary,
            "files_found": parquet_files,
            "duplicate_rows": parquet_duplicates,
        },
        "ceda": {
            **ceda_summary,
            "source_files": ceda_meta,
            "duplicate_rows": ceda_duplicates,
            "grain_limitation": (
                "Market-level records; no variety or grade fields in the "
                "retrieved price records."
            ),
        },
    },
    "date_overlap": {
        "official_vs_parquet": len(official_unique_dates & parquet_unique_dates),
        "official_vs_ceda": len(official_unique_dates & ceda_unique_dates),
        "parquet_vs_ceda": len(parquet_unique_dates & ceda_unique_dates),
    },
    "monthly_record_counts": (
        monthly_counts(official, "official_agmarknet")
        + monthly_counts(parquet, "historical_parquet")
        + monthly_counts(ceda, "ceda")
    ),
    "interpretation": [
        "Keep the three sources separate until source identity and record grain are reconciled.",
        "Do not treat absent dates as zero-price observations.",
        "Do not combine CEDA market-level observations with variety-level observations.",
        "Do not infer forecast-risk performance from CV without matched actual outcomes.",
    ],
}

# -------------------- WRITE RESEARCH OUTPUTS --------------------

json_path = OUT_DIR / "thirthahalli_source_quality_report.json"
csv_path = OUT_DIR / "thirthahalli_monthly_source_coverage.csv"
md_path = OUT_DIR / "thirthahalli_source_quality_report.md"

json_path.write_text(json.dumps(report, indent=2, default=str))

pd.DataFrame(report["monthly_record_counts"]).to_csv(
    csv_path, index=False
)

lines = [
    "# Thirthahalli Arecanut — Source Quality and Coverage",
    "",
    f"Generated: {report['generated_at_utc']}",
    "",
    "**Research-only report. No production files modified.**",
    "",
    "## Source summary",
    "",
]

for key, label in [
    ("official_agmarknet", "Official AGMARKNET"),
    ("historical_parquet", "Historical Parquet"),
    ("ceda", "CEDA"),
]:
    item = report["sources"][key]
    lines.extend([
        f"### {label}",
        f"- Records: {item['records']}",
        f"- Unique dates: {item['unique_dates']}",
        f"- Date range: {item['first_date']} to {item['last_date']}",
        f"- Exact duplicate rows: {item['exact_duplicate_rows']}",
        f"- Invalid dates: {item['invalid_dates']}",
        f"- Price validation: `{item['price_validation']}`",
        "",
    ])

lines.extend([
    "## Date overlap",
    "",
    f"- Official vs Parquet: {report['date_overlap']['official_vs_parquet']}",
    f"- Official vs CEDA: {report['date_overlap']['official_vs_ceda']}",
    f"- Parquet vs CEDA: {report['date_overlap']['parquet_vs_ceda']}",
    "",
    "## Interpretation and restrictions",
    "",
])

for item in report["interpretation"]:
    lines.append(f"- {item}")

lines.extend([
    "",
    "## Monthly coverage",
    "",
    f"Detailed monthly counts are in `{csv_path.name}`.",
    "",
])

md_path.write_text("\n".join(lines))

print("\n========== SOURCE QUALITY REPORT ==========")
print("Official:", official_summary)
print("Parquet:", parquet_summary)
print("CEDA:", ceda_summary)
print("\nDate overlap:", report["date_overlap"])
print("\n========== OUTPUT FILES ==========")
print(json_path)
print(csv_path)
print(md_path)
print("\nResearch report complete. Production files were not modified.")
