import json
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import lightgbm as lgb

warnings.filterwarnings("ignore")

BASE = Path("data/market-intelligence/historical-training/arecanut")
SOURCE = BASE / "karnataka_arecanut_monthly.csv"
ELIGIBLE = BASE / "eligible_recent_global_model_series.csv"
OUT = BASE / "global_backtest"

TEST_START = pd.Timestamp("2023-08-01")
TEST_END = pd.Timestamp("2025-07-01")
TEST_MONTHS = pd.date_range(TEST_START, TEST_END, freq="MS")

KEYS = ["Market", "Variety", "Grade"]
TARGET = "Mean_Modal_Price"

print("Loading historical monthly data...")
df = pd.read_csv(SOURCE)
eligible = pd.read_csv(ELIGIBLE)

df["Date"] = pd.to_datetime(
    df["Year"].astype(int).astype(str) + "-" +
    df["Month"].astype(int).astype(str).str.zfill(2) + "-01"
)

for col in KEYS:
    df[col] = df[col].fillna("Unknown").astype(str)
    eligible[col] = eligible[col].fillna("Unknown").astype(str)

# Select only series in the recent eligibility report.
eligible_keys = set(
    map(tuple, eligible[KEYS].itertuples(index=False, name=None))
)

df = df[
    df[KEYS].apply(tuple, axis=1).isin(eligible_keys)
].copy()

# Build a common, consecutive 24-month holdout.
selected = []
for key, group in df.groupby(KEYS):
    group = group.sort_values("Date").drop_duplicates("Date")
    dates = pd.DatetimeIndex(group["Date"])

    if not TEST_MONTHS.isin(dates).all():
        continue

    training_months = int((dates < TEST_START).sum())
    if training_months < 60:
        continue

    selected.append(key)

print("\n=== COMMON TEST WINDOW ===")
print(TEST_START.strftime("%Y-%m"), "to", TEST_END.strftime("%Y-%m"))
print("Eligible recent series:", len(eligible_keys))
print("Series with complete common test window:", len(selected))

if len(selected) < 2:
    raise RuntimeError("Not enough series have complete common test coverage.")

# Keep only selected series.
df = df[
    df[KEYS].apply(tuple, axis=1).isin(set(selected))
].copy()

# Feature engineering uses only values from previous months.
feature_frames = []

for key, group in df.groupby(KEYS):
    group = group.sort_values("Date").set_index("Date")

    calendar = pd.date_range(
        group.index.min(), TEST_END, freq="MS"
    )
    panel = group.reindex(calendar)
    panel.index.name = "Date"

    y = panel[TARGET].astype(float)

    features = pd.DataFrame(index=panel.index)
    features["Market"] = key[0]
    features["Variety"] = key[1]

    features["Month_Sin"] = np.sin(
        2 * np.pi * panel.index.month / 12
    )
    features["Month_Cos"] = np.cos(
        2 * np.pi * panel.index.month / 12
    )
    features["Year_Index"] = (
        panel.index.year + panel.index.month / 12
    )

    for lag in [1, 2, 3, 6, 12]:
        features[f"Lag_{lag}"] = y.shift(lag)

    for window in [3, 6, 12]:
        prior = y.shift(1)
        features[f"Rolling_Mean_{window}"] = (
            prior.rolling(window, min_periods=window).mean()
        )
        features[f"Rolling_Std_{window}"] = (
            prior.rolling(window, min_periods=window).std()
        )

    if "Observations" in panel.columns:
        features["Previous_Observations"] = (
            panel["Observations"].shift(1)
        )

    if "StdDev_Modal_Price" in panel.columns:
        features["Previous_Price_StdDev"] = (
            panel["StdDev_Modal_Price"].shift(1)
        )

    features[TARGET] = y
    features["Date"] = panel.index
    features["Market"] = key[0]
    features["Variety"] = key[1]
    features["Grade"] = key[2]

    feature_frames.append(features.reset_index(drop=True))

data = pd.concat(feature_frames, ignore_index=True)

# Preserve consistent categorical levels across training and prediction.
for col in ["Market", "Variety"]:
    categories = sorted(data[col].dropna().unique())
    data[col] = pd.Categorical(data[col], categories=categories)

categorical_features = ["Market", "Variety"]
excluded = {TARGET, "Date", "Grade"}
feature_columns = [
    col for col in data.columns if col not in excluded
]

predictions = []
origins = list(TEST_MONTHS)

print("\n=== ROLLING GLOBAL MODEL BACKTEST ===")
print("Forecast origins:", len(origins))
print("Series:", len(selected))
print("Maximum possible test predictions:", len(origins) * len(selected))

for i, origin in enumerate(origins, start=1):
    train = data[
        (data["Date"] < origin) &
        data[TARGET].notna() &
        data["Lag_1"].notna()
    ].copy()

    test = data[
        (data["Date"] == origin) &
        data[TARGET].notna() &
        data["Lag_1"].notna()
    ].copy()

    if len(train) < 200 or test.empty:
        print(f"Skipping {origin:%Y-%m}: insufficient data")
        continue

    X_train = train[feature_columns]
    y_train = train[TARGET]
    X_test = test[feature_columns]

    model = lgb.LGBMRegressor(
        objective="regression",
        n_estimators=150,
        learning_rate=0.03,
        num_leaves=15,
        max_depth=5,
        min_child_samples=20,
        reg_lambda=5.0,
        random_state=42,
        n_jobs=2,
        verbosity=-1
    )

    model.fit(
        X_train,
        y_train,
        categorical_feature=categorical_features
    )

    predicted = model.predict(X_test)

    for row_index, (_, row) in enumerate(test.iterrows()):
        actual = float(row[TARGET])
        lag1 = float(row["Lag_1"])

        result = {
            "Date": origin.strftime("%Y-%m"),
            "Market": row["Market"],
            "Variety": row["Variety"],
            "Grade": row["Grade"],
            "Actual": actual,
            "Last_Observed": lag1,
            "Mean_3": (
                float(row["Rolling_Mean_3"])
                if pd.notna(row["Rolling_Mean_3"]) else np.nan
            ),
            "Mean_12": (
                float(row["Rolling_Mean_12"])
                if pd.notna(row["Rolling_Mean_12"]) else np.nan
            ),
            "Seasonal_Naive_12": (
                float(row["Lag_12"])
                if pd.notna(row["Lag_12"]) else np.nan
            ),
            "LightGBM": float(predicted[row_index])
        }
        predictions.append(result)

    print(
        f"[{i:02d}/{len(origins)}] {origin:%Y-%m} | "
        f"training rows: {len(train)} | "
        f"test predictions: {len(test)}"
    )

if not predictions:
    raise RuntimeError("No predictions were generated.")

pred = pd.DataFrame(predictions)
OUT.mkdir(parents=True, exist_ok=True)

pred.to_csv(OUT / "global_predictions.csv", index=False)

# Compare all methods on their available observations.
methods = [
    "Last_Observed",
    "Mean_3",
    "Mean_12",
    "Seasonal_Naive_12",
    "LightGBM"
]

comparison = []

for method in methods:
    valid = pred[["Actual", method]].dropna()
    if valid.empty:
        continue

    actual = valid["Actual"].to_numpy()
    forecast = valid[method].to_numpy()
    error = forecast - actual

    denominator = np.abs(actual) + np.abs(forecast)
    smape = np.mean(
        np.where(
            denominator == 0,
            0,
            200 * np.abs(error) / denominator
        )
    )

    comparison.append({
        "Method": method,
        "Predictions": len(valid),
        "MAE": round(float(np.mean(np.abs(error))), 2),
        "RMSE": round(float(np.sqrt(np.mean(error ** 2))), 2),
        "sMAPE_Percent": round(float(smape), 2)
    })

comparison = pd.DataFrame(comparison).sort_values("MAE")
comparison.to_csv(OUT / "global_model_comparison.csv", index=False)

# Also calculate performance separately for each market-variety series.
series_results = []

for key, group in pred.groupby(KEYS):
    for method in methods:
        valid = group[["Actual", method]].dropna()
        if valid.empty:
            continue

        error = valid[method].to_numpy() - valid["Actual"].to_numpy()

        series_results.append({
            "Market": key[0],
            "Variety": key[1],
            "Grade": key[2],
            "Method": method,
            "Predictions": len(valid),
            "MAE": round(float(np.mean(np.abs(error))), 2),
            "RMSE": round(float(np.sqrt(np.mean(error ** 2))), 2)
        })

series_comparison = pd.DataFrame(series_results)
series_comparison.to_csv(
    OUT / "global_series_comparison.csv", index=False
)

summary = {
    "test_start": TEST_START.strftime("%Y-%m"),
    "test_end": TEST_END.strftime("%Y-%m"),
    "eligible_recent_series": len(eligible_keys),
    "selected_series": len(selected),
    "forecast_origins": len(origins),
    "generated_predictions": len(pred),
    "method_comparison": comparison.to_dict(orient="records"),
    "selected_series_keys": [
        {"Market": k[0], "Variety": k[1], "Grade": k[2]}
        for k in selected
    ]
}

with open(OUT / "global_backtest_summary.json", "w") as f:
    json.dump(summary, f, indent=2)

print("\n=== GLOBAL MODEL COMPARISON (LOWER IS BETTER) ===")
print(comparison.to_string(index=False))

print("\n=== LIGHTGBM VS LAST-OBSERVED BASELINE ===")
lookup = comparison.set_index("Method")
if "LightGBM" in lookup.index and "Last_Observed" in lookup.index:
    base_mae = lookup.loc["Last_Observed", "MAE"]
    model_mae = lookup.loc["LightGBM", "MAE"]
    change = (model_mae - base_mae) / base_mae * 100

    if change < 0:
        print(f"LightGBM MAE improvement: {abs(change):.2f}%")
    else:
        print(f"LightGBM MAE worse by: {change:.2f}%")

print("\n=== OUTPUT FILES ===")
print(OUT / "global_predictions.csv")
print(OUT / "global_model_comparison.csv")
print(OUT / "global_series_comparison.csv")
print(OUT / "global_backtest_summary.json")
