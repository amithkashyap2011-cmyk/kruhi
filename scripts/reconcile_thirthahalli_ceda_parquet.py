from pathlib import Path
import json
import pandas as pd
import hashlib
from datetime import datetime, timezone

ROOT = Path.cwd()

BASE = ROOT / "data/market-intelligence/research/thirthahalli-daily-dispersion"
PARQUET_DIR = ROOT / "data/market-intelligence/source-datasets/mandi-india-daily-prices-2001-2026/data/mandi_daily_by_year"
OUT = BASE / "source-quality"
OUT.mkdir(parents=True, exist_ok=True)

CEDA_FILES = [
    BASE / "ceda/ceda_prices_market_3976_20261206T023730Z.json",
    BASE / "ceda/ceda_prices_market_4114_20261206T023731Z.json",
]

def load_ceda():
    frames = []
    for path in CEDA_FILES:
        root = json.loads(path.read_text())
        records = root["output"]["data"]
        df = pd.DataFrame(records)
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        df["market_id"] = pd.to_numeric(df["market_id"], errors="coerce")
        for c in ["min_price", "modal_price", "max_price"]:
            df[c] = pd.to_numeric(df[c], errors="coerce")
        frames.append(df)
    return pd.concat(frames, ignore_index=True)

def load_parquet():
    frames = []
    for year in [2023, 2024, 2025]:
        path = PARQUET_DIR / f"mandi_daily_{year}.parquet"
        if not path.exists():
            continue
        df = pd.read_parquet(path)
        mask = (
            df["State"].astype(str).str.contains("karnataka", case=False, na=False)
            & df["District"].astype(str).str.contains("shimoga|shivamogga", case=False, na=False)
            & df["Market"].astype(str).str.contains("theertahalli", case=False, na=False)
            & df["Commodity"].astype(str).str.contains("arecanut", case=False, na=False)
        )
        df = df.loc[mask].copy()
        df["date"] = pd.to_datetime(df["Arrival_Date"], errors="coerce")
        for c in ["Min_Price", "Modal_Price", "Max_Price"]:
            df[c] = pd.to_numeric(df[c], errors="coerce")
        frames.append(df)
    return pd.concat(frames, ignore_index=True)

ceda = load_ceda()
parquet = load_parquet()

# Remove exact duplicate source records for comparison only.
ceda = ceda.drop_duplicates(
    subset=["date", "market_id", "min_price", "modal_price", "max_price"]
).copy()

parquet = parquet.drop_duplicates(
    subset=["date", "Market", "Variety", "Grade",
            "Min_Price", "Modal_Price", "Max_Price"]
).copy()

ceda["price_tuple"] = list(zip(
    ceda["min_price"], ceda["modal_price"], ceda["max_price"]
))
parquet["price_tuple"] = list(zip(
    parquet["Min_Price"], parquet["Modal_Price"], parquet["Max_Price"]
))

ceda_dates = set(ceda["date"].dropna().dt.date)
parquet_dates = set(parquet["date"].dropna().dt.date)
common_dates = sorted(ceda_dates & parquet_dates)

parquet_by_date = {
    d: set(g["price_tuple"])
    for d, g in parquet.groupby(parquet["date"].dt.date)
}

parquet_daily = parquet.groupby(parquet["date"].dt.date).agg(
    parquet_records=("Modal_Price", "size"),
    parquet_min_of_min=("Min_Price", "min"),
    parquet_max_of_max=("Max_Price", "max"),
    parquet_min_modal=("Modal_Price", "min"),
    parquet_max_modal=("Modal_Price", "max"),
    parquet_median_modal=("Modal_Price", "median"),
).reset_index(names="date_key")

ceda_rows = []
for row in ceda.itertuples(index=False):
    day = row.date.date() if pd.notna(row.date) else None
    if day not in common_dates:
        continue

    ptuples = parquet_by_date.get(day, set())
    ctuple = (row.min_price, row.modal_price, row.max_price)

    exact = ctuple in ptuples
    daily = parquet_daily.loc[parquet_daily["date_key"] == day]

    if not daily.empty:
        p = daily.iloc[0]
        modal_inside_range = (
            p["parquet_min_modal"] <= row.modal_price <= p["parquet_max_modal"]
        )
        min_inside_daily_range = (
            p["parquet_min_of_min"] <= row.min_price <= p["parquet_max_of_max"]
        )
        max_inside_daily_range = (
            p["parquet_min_of_min"] <= row.max_price <= p["parquet_max_of_max"]
        )
        median_difference = row.modal_price - p["parquet_median_modal"]
        parquet_count = int(p["parquet_records"])
    else:
        modal_inside_range = min_inside_daily_range = max_inside_daily_range = False
        median_difference = None
        parquet_count = 0

    ceda_rows.append({
        "date": str(day),
        "market_id": int(row.market_id),
        "ceda_min": row.min_price,
        "ceda_modal": row.modal_price,
        "ceda_max": row.max_price,
        "exact_tuple_match": exact,
        "ceda_modal_inside_parquet_modal_range": modal_inside_range,
        "ceda_min_inside_parquet_daily_price_range": min_inside_daily_range,
        "ceda_max_inside_parquet_daily_price_range": max_inside_daily_range,
        "parquet_records_that_day": parquet_count,
        "ceda_modal_minus_parquet_median_modal": median_difference,
    })

comparison = pd.DataFrame(ceda_rows)

if not comparison.empty:
    comparison.to_csv(OUT / "ceda_parquet_record_comparison.csv", index=False)

summary = {
    "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    "research_only": True,
    "source_records_after_exact_deduplication": {
        "ceda": len(ceda),
        "parquet": len(parquet),
    },
    "date_coverage": {
        "common_dates": len(common_dates),
        "first_common_date": str(common_dates[0]) if common_dates else None,
        "last_common_date": str(common_dates[-1]) if common_dates else None,
    },
    "ceda_records_on_common_dates": len(comparison),
    "exact_tuple_matches": int(comparison["exact_tuple_match"].sum()) if not comparison.empty else 0,
    "modal_inside_parquet_modal_range": int(comparison["ceda_modal_inside_parquet_modal_range"].sum()) if not comparison.empty else 0,
    "min_inside_parquet_daily_range": int(comparison["ceda_min_inside_parquet_daily_price_range"].sum()) if not comparison.empty else 0,
    "max_inside_parquet_daily_range": int(comparison["ceda_max_inside_parquet_daily_price_range"].sum()) if not comparison.empty else 0,
    "by_market_id": {},
    "limitations": [
        "CEDA records do not contain variety or grade.",
        "Parquet records are variety and grade specific.",
        "A price falling inside a daily range is not proof of source equivalence.",
        "Exact tuple matches are evidence of agreement, not proof of record identity.",
    ],
}

for market_id, group in comparison.groupby("market_id"):
    summary["by_market_id"][str(int(market_id))] = {
        "records": len(group),
        "exact_tuple_matches": int(group["exact_tuple_match"].sum()),
        "modal_inside_parquet_modal_range": int(
            group["ceda_modal_inside_parquet_modal_range"].sum()
        ),
    }

summary_path = OUT / "ceda_parquet_reconciliation_summary.json"
summary_path.write_text(json.dumps(summary, indent=2))

print("\n========== CEDA / PARQUET RECONCILIATION ==========")
print(json.dumps(summary, indent=2))
print("\nDetailed comparison:")
print(OUT / "ceda_parquet_record_comparison.csv")
print("\nSummary:")
print(summary_path)
print("\nRead-only reconciliation complete. No production files modified.")
