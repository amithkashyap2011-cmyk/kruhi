from pathlib import Path
from collections import defaultdict
import json
import csv
import pyarrow.parquet as pq
import pandas as pd

ROOT = Path("data/market-intelligence/source-datasets/mandi-india-daily-prices-2001-2026/data/mandi_daily_by_year")
OUT = Path("data/market-intelligence/historical-training/arecanut")
OUT.mkdir(parents=True, exist_ok=True)

files = sorted(ROOT.glob("*.parquet"))
if not files:
    raise SystemExit(f"No Parquet files found in: {ROOT.resolve()}")

monthly = defaultdict(lambda: [0, 0.0, 0.0, float("inf"), float("-inf"), None, None])
markets = defaultdict(int)
years = defaultdict(int)
varieties = defaultdict(int)

total_rows = 0
matched_rows = 0

print(f"Found {len(files)} Parquet files")
print("Scanning Karnataka arecanut records in batches...")

for file_no, path in enumerate(files, 1):
    parquet = pq.ParquetFile(path)
    print(f"[{file_no}/{len(files)}] {path.name}")

    for batch in parquet.iter_batches(
        batch_size=100_000,
        columns=[
            "State", "District", "Market", "Commodity", "Variety",
            "Grade", "Arrival_Date", "Modal_Price"
        ]
    ):
        df = batch.to_pandas()
        total_rows += len(df)

        state = df["State"].astype("string").str.strip().str.lower()
        commodity = df["Commodity"].astype("string").str.strip().str.lower()

        mask = (
            state.eq("karnataka")
            & commodity.str.contains(r"areca|betelnut|supari", na=False)
        )
        df = df.loc[mask].copy()

        if df.empty:
            continue

        df["Modal_Price"] = pd.to_numeric(df["Modal_Price"], errors="coerce")
        df["Arrival_Date"] = pd.to_datetime(df["Arrival_Date"], errors="coerce")
        df = df[
            df["Modal_Price"].notna()
            & (df["Modal_Price"] > 0)
            & df["Arrival_Date"].notna()
        ]

        matched_rows += len(df)

        for row in df.itertuples(index=False):
            state, district, market, commodity, variety, grade, date, price = row
            year, month = date.year, date.month

            key = (
                str(state), str(district), str(market), str(commodity),
                str(variety), str(grade), year, month
            )
            a = monthly[key]
            price = float(price)
            a[0] += 1
            a[1] += price
            a[2] += price * price
            a[3] = min(a[3], price)
            a[4] = max(a[4], price)
            a[5] = date.date().isoformat() if a[5] is None else min(a[5], date.date().isoformat())
            a[6] = date.date().isoformat() if a[6] is None else max(a[6], date.date().isoformat())

            markets[(str(district), str(market))] += 1
            years[year] += 1
            varieties[(str(commodity), str(variety))] += 1

print("\nWriting reports...")

monthly_path = OUT / "karnataka_arecanut_monthly.csv"
with monthly_path.open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow([
        "State", "District", "Market", "Commodity", "Variety", "Grade",
        "Year", "Month", "Observations", "Mean_Modal_Price",
        "StdDev_Modal_Price", "Min_Observed_Price", "Max_Observed_Price",
        "First_Arrival_Date", "Last_Arrival_Date"
    ])
    for key, a in sorted(monthly.items()):
        n, total, squares, low, high, first, last = a
        mean = total / n
        variance = max(0.0, squares / n - mean * mean)
        w.writerow([*key, n, round(mean, 2), round(variance ** 0.5, 2),
                    low, high, first, last])

def write_counts(filename, headers, records):
    with (OUT / filename).open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(records)

write_counts(
    "karnataka_arecanut_market_coverage.csv",
    ["District", "Market", "Daily_Observations"],
    [[d, m, n] for (d, m), n in sorted(markets.items())]
)
write_counts(
    "karnataka_arecanut_yearly_coverage.csv",
    ["Year", "Daily_Observations"],
    [[y, n] for y, n in sorted(years.items())]
)
write_counts(
    "karnataka_arecanut_variety_coverage.csv",
    ["Commodity", "Variety", "Daily_Observations"],
    [[c, v, n] for (c, v), n in sorted(varieties.items())]
)

summary = {
    "source_directory": str(ROOT),
    "files_scanned": len(files),
    "total_source_rows_scanned": total_rows,
    "matching_karnataka_arecanut_rows": matched_rows,
    "monthly_series_rows": len(monthly),
    "markets_found": len(markets),
    "years_found": sorted(years),
    "yearly_observations": {str(y): n for y, n in sorted(years.items())},
    "monthly_price_method": "Unweighted arithmetic mean of daily Modal_Price",
    "note": "This is historical data preparation and coverage analysis, not model training. The source does not provide quantity-weighted aggregation here."
}
(OUT / "karnataka_arecanut_summary.json").write_text(
    json.dumps(summary, indent=2), encoding="utf-8"
)

print("\nSCAN COMPLETE")
print(json.dumps(summary, indent=2))
print(f"\nReports saved in: {OUT.resolve()}")
