from pathlib import Path
from datetime import datetime, timezone
import json
import hashlib
import pandas as pd
import numpy as np

ROOT = Path.cwd()

PARQUET_DIR = ROOT / (
    "data/market-intelligence/source-datasets/"
    "mandi-india-daily-prices-2001-2026/data/mandi_daily_by_year"
)

OFFICIAL_FILE = ROOT / (
    "data/market-intelligence/research/thirthahalli-daily-dispersion/"
    "api-feed-tests/thirthahalli_arecanut_20261206T021737Z.json"
)

OUT_DIR = ROOT / (
    "data/market-intelligence/research/thirthahalli-daily-dispersion/"
    "historical-cv"
)
OUT_DIR.mkdir(parents=True, exist_ok=True)

YEARS = [2023, 2024, 2025, 2026]
PRIMARY_MIN_N = 5
SENSITIVITY_MIN_N = 3

KEYS = ["source", "date", "variety", "grade"]
PRICE_COLUMNS = ["min_price", "modal_price", "max_price"]


def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_parquet():
    frames = []
    files = []

    for year in YEARS:
        path = PARQUET_DIR / f"mandi_daily_{year}.parquet"
        if not path.exists():
            print("WARNING: Missing", path.name)
            continue

        df = pd.read_parquet(path)
        files.append({
            "file": path.name,
            "sha256": sha256(path),
        })

        mask = (
            df["State"].astype(str).str.contains(
                "karnataka", case=False, na=False
            )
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
        part["date"] = pd.to_datetime(
            part["Arrival_Date"], errors="coerce"
        )

        part = part.rename(columns={
            "Variety": "variety",
            "Grade": "grade",
            "Min_Price": "min_price",
            "Modal_Price": "modal_price",
            "Max_Price": "max_price",
            "Market": "market",
            "Commodity": "commodity",
            "State": "state",
            "District": "district",
        })

        part["source"] = "historical_parquet"

        for col in PRICE_COLUMNS:
            part[col] = pd.to_numeric(part[col], errors="coerce")

        frames.append(part[[
            "source", "date", "variety", "grade",
            *PRICE_COLUMNS, "market", "commodity",
            "state", "district"
        ]])

    if not frames:
        raise RuntimeError("No historical Parquet records found")

    return pd.concat(frames, ignore_index=True), files


def load_official():
    root = json.loads(OFFICIAL_FILE.read_text())
    records = []

    for page in root.get("pages", []):
        records.extend(page.get("payload", {}).get("records", []))

    df = pd.DataFrame(records).rename(columns={
        "Arrival_Date": "date",
        "Variety": "variety",
        "Grade": "grade",
        "Min_Price": "min_price",
        "Modal_Price": "modal_price",
        "Max_Price": "max_price",
        "Market": "market",
        "Commodity": "commodity",
        "State": "state",
        "District": "district",
    })

    df["date"] = pd.to_datetime(
        df["date"], format="%d/%m/%Y", errors="coerce"
    )
    df["source"] = "official_agmarknet"

    for col in PRICE_COLUMNS:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    return df[[
        "source", "date", "variety", "grade",
        *PRICE_COLUMNS, "market", "commodity",
        "state", "district"
    ]]


def clean_and_validate(df):
    df = df.copy()

    before = len(df)

    # Remove only exact duplicate observations.
    exact_columns = [
        "source", "date", "variety", "grade",
        *PRICE_COLUMNS, "market", "commodity",
        "state", "district"
    ]

    df = df.drop_duplicates(subset=exact_columns).copy()
    exact_removed = before - len(df)

    # A remaining duplicate key means different observations exist
    # for the same date, variety and grade. Do not silently aggregate.
    conflicts = df.duplicated(subset=KEYS, keep=False)

    if conflicts.any():
        conflict_path = OUT_DIR / (
            "conflicting_date_variety_grade_rows.csv"
        )
        df.loc[conflicts].sort_values(KEYS).to_csv(
            conflict_path, index=False
        )
        raise RuntimeError(
            "Conflicting date-variety-grade observations remain. "
            f"Review {conflict_path}. CV calculation stopped."
        )

    return df, exact_removed


def calculate_cv(df):
    df = df.dropna(
        subset=["date", "variety", "grade", "modal_price"]
    ).copy()

    df = df[df["modal_price"] > 0].copy()
    df["month"] = df["date"].dt.to_period("M").astype(str)

    keys = ["source", "month", "variety", "grade"]

    result = (
        df.groupby(keys, dropna=False)
        .agg(
            n=("modal_price", "count"),
            mean_modal_price=("modal_price", "mean"),
            std_modal_price=("modal_price", "std"),
            min_modal_price=("modal_price", "min"),
            max_modal_price=("modal_price", "max"),
            unique_trading_dates=("date", "nunique"),
        )
        .reset_index()
    )

    result["cv_pct"] = (
        result["std_modal_price"]
        / result["mean_modal_price"]
        * 100
    )

    result["cv_pct"] = result["cv_pct"].replace(
        [np.inf, -np.inf], np.nan
    )

    result["sample_status"] = np.select(
        [
            result["n"] >= PRIMARY_MIN_N,
            result["n"] >= SENSITIVITY_MIN_N,
        ],
        [
            "primary_eligible",
            "sensitivity_only",
        ],
        default="insufficient_observations",
    )

    result["partial_month_note"] = ""

    result.loc[
        (result["source"] == "official_agmarknet")
        & (result["month"] == "2026-12"),
        "partial_month_note"
    ] = "Partial month; official feed ends 2026-12-05"

    result.loc[
        (result["source"] == "historical_parquet")
        & (result["month"] == "2026-04"),
        "partial_month_note"
    ] = "Partial month; historical Parquet ends 2026-04-18"

    return result.sort_values(keys).reset_index(drop=True)


def quality_summary(df):
    output = {}

    for source, group in df.groupby("source"):
        invalid_order = (
            (group["min_price"] > group["modal_price"])
            | (group["modal_price"] > group["max_price"])
        )

        output[source] = {
            "records_after_deduplication": int(len(group)),
            "invalid_dates": int(group["date"].isna().sum()),
            "missing_modal_prices": int(
                group["modal_price"].isna().sum()
            ),
            "non_positive_modal_prices": int(
                (group["modal_price"].dropna() <= 0).sum()
            ),
            "price_order_violations": int(invalid_order.sum()),
            "duplicate_date_variety_grade_keys": int(
                group.duplicated(subset=["date", "variety", "grade"]).sum()
            ),
            "first_date": str(group["date"].min().date()),
            "last_date": str(group["date"].max().date()),
            "variety_counts": {
                str(k): int(v)
                for k, v in group["variety"].value_counts().items()
            },
            "grade_counts": {
                str(k): int(v)
                for k, v in group["grade"].value_counts().items()
            },
        }

    return output


# -------------------- LOAD AND CLEAN --------------------

historical, parquet_files = load_parquet()
official = load_official()

historical, historical_duplicates_removed = clean_and_validate(
    historical
)
official, official_duplicates_removed = clean_and_validate(
    official
)

# Keep sources separate; never merge their observation populations.
combined = pd.concat(
    [historical, official],
    ignore_index=True
)

# -------------------- QUALITY CHECKS --------------------

quality = quality_summary(combined)

# Stop if data quality is not suitable for CV.
if combined["date"].isna().any():
    raise RuntimeError("Invalid dates remain; CV calculation stopped.")

if combined[PRICE_COLUMNS].isna().any().any():
    raise RuntimeError("Missing prices remain; CV calculation stopped.")

if (combined["modal_price"] <= 0).any():
    raise RuntimeError("Non-positive modal prices remain.")

bad_order = (
    (combined["min_price"] > combined["modal_price"])
    | (combined["modal_price"] > combined["max_price"])
)

if bad_order.any():
    raise RuntimeError("Invalid Min/Modal/Max ordering remains.")

# -------------------- CALCULATE CV --------------------

cv = calculate_cv(combined)

csv_path = OUT_DIR / (
    "thirthahalli_historical_monthly_variety_grade_cv_deduplicated.csv"
)
json_path = OUT_DIR / (
    "thirthahalli_historical_monthly_variety_grade_cv_deduplicated.json"
)
quality_path = OUT_DIR / (
    "thirthahalli_historical_cv_quality_deduplicated.json"
)

cv.to_csv(csv_path, index=False)

report = {
    "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    "research_only": True,
    "production_files_modified": False,
    "method": {
        "metric": "Coefficient of Variation",
        "formula": "sample standard deviation / mean modal price * 100",
        "standard_deviation_ddof": 1,
        "primary_minimum_observations": PRIMARY_MIN_N,
        "sensitivity_minimum_observations": SENSITIVITY_MIN_N,
        "grouping": ["source", "month", "variety", "grade"],
        "exact_duplicates_removed": True,
        "conflicting_duplicate_keys_allowed": False,
        "missing_dates_treated_as_zero": False,
        "sources_combined": False,
    },
    "deduplication": {
        "historical_parquet_exact_duplicates_removed":
            historical_duplicates_removed,
        "official_agmarknet_exact_duplicates_removed":
            official_duplicates_removed,
    },
    "historical_parquet_files": parquet_files,
    "quality_by_source": quality,
    "cv_rows": int(len(cv)),
    "sample_status_counts": {
        str(k): int(v)
        for k, v in cv["sample_status"].value_counts().items()
    },
    "cv_rows_by_source": {
        str(k): int(v)
        for k, v in cv.groupby("source").size().items()
    },
    "outputs": {
        "csv": str(csv_path),
        "json": str(json_path),
        "quality_json": str(quality_path),
    },
    "limitations": [
        "Historical Parquet and official AGMARKNET remain separate sources.",
        "FAQ, Local and Ref grade-1 are analyzed separately.",
        "CV describes observed price dispersion, not forecast-error probability.",
        "Partial months are not equivalent to complete months.",
        "No production forecast or confidence logic is changed.",
    ],
}

json_path.write_text(
    json.dumps(cv.to_dict(orient="records"), indent=2, default=str)
)
quality_path.write_text(json.dumps(report, indent=2, default=str))

print("\n========== DEDUPLICATION ==========")
print("Historical Parquet duplicates removed:",
      historical_duplicates_removed)
print("Official AGMARKNET duplicates removed:",
      official_duplicates_removed)

print("\n========== CORRECTED CV ANALYSIS ==========")
print("Historical Parquet records:", len(historical))
print("Official AGMARKNET records:", len(official))
print("Total monthly CV rows:", len(cv))

print("\n========== QUALITY BY SOURCE ==========")
print(json.dumps(quality, indent=2))

print("\n========== SAMPLE STATUS ==========")
print(cv["sample_status"].value_counts().to_string())

print("\n========== CV ROWS BY SOURCE ==========")
print(cv.groupby("source").size().to_string())

print("\n========== OUTPUT FILES ==========")
print(csv_path)
print(json_path)
print(quality_path)

print("\nCorrected research analysis complete.")
print("Production files were not modified.")
