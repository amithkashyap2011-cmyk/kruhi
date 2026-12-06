from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import json

ROOT = Path.cwd()

BASE = ROOT / (
    "data/market-intelligence/research/thirthahalli-daily-dispersion/"
    "historical-cv"
)

INPUT = BASE / (
    "thirthahalli_historical_monthly_variety_grade_cv_deduplicated.csv"
)

OUT = BASE / "dispersion-patterns"
OUT.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(INPUT)

df["cv_pct"] = pd.to_numeric(df["cv_pct"], errors="coerce")
df["n"] = pd.to_numeric(df["n"], errors="coerce")

# Only n >= 5 is used for the primary descriptive analysis.
primary = df[
    (df["sample_status"] == "primary_eligible")
    & df["cv_pct"].notna()
].copy()

sensitivity = df[
    (df["sample_status"] == "sensitivity_only")
    & df["cv_pct"].notna()
].copy()

# --------------------------------------------------
# 1. VARIETY-GRADE STABILITY
# --------------------------------------------------

series_keys = ["source", "variety", "grade"]

stability = (
    primary.groupby(series_keys)
    .agg(
        eligible_months=("cv_pct", "count"),
        median_cv_pct=("cv_pct", "median"),
        mean_cv_pct=("cv_pct", "mean"),
        q25_cv_pct=("cv_pct", lambda x: x.quantile(0.25)),
        q75_cv_pct=("cv_pct", lambda x: x.quantile(0.75)),
        maximum_cv_pct=("cv_pct", "max"),
        minimum_cv_pct=("cv_pct", "min"),
        median_observations=("n", "median"),
    )
    .reset_index()
)

stability["cv_iqr_pct"] = (
    stability["q75_cv_pct"] - stability["q25_cv_pct"]
)

stability = stability.sort_values(
    ["source", "grade", "median_cv_pct"],
    ascending=[True, True, False]
)

# --------------------------------------------------
# 2. MONTHLY DISPERSION RANKINGS
# --------------------------------------------------

rank_keys = ["source", "grade"]

primary["within_group_percentile"] = (
    primary.groupby(rank_keys)["cv_pct"]
    .rank(pct=True, method="average") * 100
)

primary["rank_within_source_grade"] = (
    primary.groupby(rank_keys)["cv_pct"]
    .rank(ascending=False, method="min")
)

# Rank only within source and grade, not across different datasets.
ranked = primary.sort_values(
    ["source", "grade", "cv_pct"],
    ascending=[True, True, False]
)

# --------------------------------------------------
# 3. MONTHLY SUMMARY BY SOURCE AND GRADE
# --------------------------------------------------

monthly_summary = (
    primary.groupby(["source", "grade", "month"])
    .agg(
        eligible_variety_count=("variety", "nunique"),
        median_cv_pct=("cv_pct", "median"),
        mean_cv_pct=("cv_pct", "mean"),
        maximum_cv_pct=("cv_pct", "max"),
        median_observations=("n", "median"),
    )
    .reset_index()
)

# --------------------------------------------------
# 4. SENSITIVITY RESULTS
# --------------------------------------------------

sensitivity_summary = (
    sensitivity.groupby(["source", "grade"])
    .agg(
        sensitivity_groups=("cv_pct", "count"),
        median_cv_pct=("cv_pct", "median"),
        maximum_cv_pct=("cv_pct", "max"),
    )
    .reset_index()
)

# --------------------------------------------------
# 5. EXPORT
# --------------------------------------------------

stability_path = OUT / "variety_grade_stability.csv"
ranked_path = OUT / "monthly_dispersion_rankings.csv"
monthly_path = OUT / "monthly_dispersion_summary.csv"
sensitivity_path = OUT / "sensitivity_only_summary.csv"
report_path = OUT / "dispersion_patterns_report.json"

stability.to_csv(stability_path, index=False)
ranked.to_csv(ranked_path, index=False)
monthly_summary.to_csv(monthly_path, index=False)
sensitivity_summary.to_csv(sensitivity_path, index=False)

report = {
    "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    "research_only": True,
    "production_files_modified": False,
    "input_file": str(INPUT),
    "method": {
        "primary_minimum_observations": 5,
        "sensitivity_observations": "3 to 4",
        "ranking": "Within each source and grade",
        "cross_source_cv_comparison": False,
        "risk_probability_claims": False,
    },
    "primary_groups": len(primary),
    "sensitivity_groups": len(sensitivity),
    "variety_grade_series": stability.to_dict(orient="records"),
    "highest_dispersion_groups": (
        ranked.head(20).to_dict(orient="records")
    ),
    "monthly_summaries": monthly_summary.to_dict(orient="records"),
    "sensitivity_summary": sensitivity_summary.to_dict(orient="records"),
    "outputs": {
        "stability": str(stability_path),
        "rankings": str(ranked_path),
        "monthly_summary": str(monthly_path),
        "sensitivity": str(sensitivity_path),
    },
    "limitations": [
        "CV is descriptive and does not establish forecast error.",
        "Rankings are within source and grade only.",
        "Different source periods are not directly comparable.",
        "Small samples may produce unstable CV estimates.",
        "No production forecast or confidence logic is changed.",
    ],
}

report_path.write_text(json.dumps(report, indent=2, default=str))

print("\n========== DISPERSION PATTERN ANALYSIS ==========")
print("Primary eligible groups:", len(primary))
print("Sensitivity groups:", len(sensitivity))

print("\n========== VARIETY-GRADE STABILITY ==========")
print(
    stability.to_string(
        index=False,
        max_rows=100
    )
)

print("\n========== TOP 20 DISPERSION OBSERVATIONS ==========")
print(
    ranked[
        [
            "source", "month", "variety", "grade",
            "n", "cv_pct", "within_group_percentile"
        ]
    ].head(20).to_string(index=False)
)

print("\n========== MONTHLY SUMMARY ==========")
print(monthly_summary.to_string(index=False))

print("\n========== OUTPUT FILES ==========")
print(stability_path)
print(ranked_path)
print(monthly_path)
print(sensitivity_path)
print(report_path)

print("\nDispersion pattern analysis complete.")
print("Production files were not modified.")
