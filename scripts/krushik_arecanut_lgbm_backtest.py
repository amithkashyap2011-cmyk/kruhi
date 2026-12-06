from pathlib import Path
import json
import warnings

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor

warnings.filterwarnings("ignore")

BASE = Path("data/market-intelligence/historical-training/arecanut")
SOURCE = BASE / "karnataka_arecanut_monthly.csv"
OUT = BASE / "backtest"
OUT.mkdir(parents=True, exist_ok=True)

TEST_MONTHS = 24
MIN_TRAINING = 48

SERIES = [
    ("Sirsi", "Bilegotu", "FAQ"),
    ("Shimogga (Theertahalli)", "Rashi", "FAQ"),
]

df = pd.read_csv(SOURCE)
df["Year"] = pd.to_numeric(df["Year"])
df["Month"] = pd.to_numeric(df["Month"])
df["Mean_Modal_Price"] = pd.to_numeric(df["Mean_Modal_Price"])

all_predictions = []
all_metrics = []

def metrics(actual, predicted):
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    error = actual - predicted

    return {
        "MAE": round(float(np.mean(np.abs(error))), 2),
        "RMSE": round(float(np.sqrt(np.mean(error ** 2))), 2),
        "sMAPE_pct": round(float(np.mean(
            200 * np.abs(error) /
            np.maximum(np.abs(actual) + np.abs(predicted), 1e-9)
        )), 2),
    }

def make_features(y):
    X = pd.DataFrame(index=y.index)

    for lag in [1, 2, 3, 6, 12, 24]:
        X[f"lag_{lag}"] = y.shift(lag)

    previous = y.shift(1)

    for window in [3, 6, 12]:
        X[f"rolling_mean_{window}"] = (
            previous.rolling(window, min_periods=1).mean()
        )

    for window in [3, 6, 12]:
        X[f"rolling_std_{window}"] = (
            previous.rolling(window, min_periods=2).std()
        )

    X["month"] = X.index.month
    X["month_sin"] = np.sin(2 * np.pi * X.index.month / 12)
    X["month_cos"] = np.cos(2 * np.pi * X.index.month / 12)
    X["time_index"] = np.arange(len(X))

    return X.replace([np.inf, -np.inf], np.nan)

for market, variety, grade in SERIES:
    print(f"\n{'=' * 65}")
    print(f"SERIES: {market} | {variety} | {grade}")
    print("=" * 65)

    part = df[
        df["Market"].astype(str).str.strip().str.casefold().eq(market.casefold())
        & df["Variety"].astype(str).str.strip().str.casefold().eq(variety.casefold())
        & df["Grade"].astype(str).str.strip().str.casefold().eq(grade.casefold())
    ].copy()

    if part.empty:
        print("SERIES NOT FOUND - skipping")
        continue

    part["Date"] = pd.to_datetime(
        part["Year"].astype(int).astype(str) + "-" +
        part["Month"].astype(int).astype(str).str.zfill(2) + "-01"
    )

    # The source has one monthly aggregate per series.
    part = part.groupby("Date")["Mean_Modal_Price"].mean().sort_index()

    # Preserve missing calendar months as missing values.
    full_index = pd.date_range(
        part.index.min(), part.index.max(), freq="MS"
    )
    y = part.reindex(full_index)
    y.index.name = "Date"

    X = make_features(y)

    test_dates = y[y.notna()].index[-TEST_MONTHS:]
    predictions = []

    print(f"Available observed months: {int(y.notna().sum())}")
    print(f"Calendar span: {y.index.min():%Y-%m} to {y.index.max():%Y-%m}")
    print(f"Backtest observations: {len(test_dates)}")

    for test_date in test_dates:
        train_mask = (y.index < test_date) & y.notna()
        X_train = X.loc[train_mask]
        y_train = y.loc[train_mask]

        if len(y_train) < MIN_TRAINING:
            continue

        actual = float(y.loc[test_date])
        features = X.loc[[test_date]]

        # Baseline 1: last available historical observation.
        last_value = float(y_train.iloc[-1])

        # Baseline 2: same calendar month one year earlier.
        seasonal_date = test_date - pd.DateOffset(years=1)
        seasonal_value = y.get(seasonal_date, np.nan)
        if pd.isna(seasonal_value):
            seasonal_value = last_value

        # Baselines use the last 3 and 12 observed prices.
        mean3 = float(y_train.tail(3).mean())
        mean12 = float(y_train.tail(12).mean())

        model = LGBMRegressor(
            objective="regression",
            n_estimators=250,
            learning_rate=0.03,
            num_leaves=7,
            max_depth=4,
            min_child_samples=8,
            reg_lambda=2.0,
            random_state=42,
            verbosity=-1,
            n_jobs=2,
        )

        model.fit(X_train, y_train)
        lgbm_prediction = max(1.0, float(model.predict(features)[0]))

        row = {
            "Market": market,
            "Variety": variety,
            "Grade": grade,
            "Forecast_Month": test_date.strftime("%Y-%m"),
            "Actual": actual,
            "Last_Observed": last_value,
            "Seasonal_Naive_12": float(seasonal_value),
            "Mean_3": mean3,
            "Mean_12": mean12,
            "LightGBM": lgbm_prediction,
            "Training_Observations": len(y_train),
        }

        predictions.append(row)
        all_predictions.append(row)

    if not predictions:
        print("Not enough training observations.")
        continue

    pred = pd.DataFrame(predictions)

    methods = [
        "Last_Observed",
        "Seasonal_Naive_12",
        "Mean_3",
        "Mean_12",
        "LightGBM",
    ]

    for method in methods:
        result = metrics(pred["Actual"], pred[method])
        all_metrics.append({
            "Market": market,
            "Variety": variety,
            "Grade": grade,
            "Method": method,
            "Test_Observations": len(pred),
            **result,
        })

    print("\nMODEL COMPARISON")
    comparison = pd.DataFrame([
        {
            "Method": method,
            **metrics(pred["Actual"], pred[method])
        }
        for method in methods
    ]).sort_values("MAE")

    print(comparison.to_string(index=False))

    print("\nLatest predictions:")
    print(pred.tail(5).to_string(index=False))

if not all_predictions:
    raise SystemExit(
        "No backtest completed. Check market/variety names and source data."
    )

predictions_df = pd.DataFrame(all_predictions)
metrics_df = pd.DataFrame(all_metrics)

predictions_df.to_csv(OUT / "arecanut_lgbm_predictions.csv", index=False)
metrics_df.to_csv(OUT / "arecanut_lgbm_model_comparison.csv", index=False)

summary = {
    "experiment": "Karnataka Arecanut historical LightGBM challenger",
    "evaluation": "Rolling one-month-ahead chronological backtest",
    "test_months": TEST_MONTHS,
    "minimum_training_observations": MIN_TRAINING,
    "series": SERIES,
    "metrics": all_metrics,
    "warning": (
        "This is a historical experiment. It does not establish "
        "future forecasting accuracy or production readiness."
    ),
}

(OUT / "arecanut_lgbm_backtest_summary.json").write_text(
    json.dumps(summary, indent=2), encoding="utf-8"
)

print("\n" + "=" * 65)
print("BACKTEST COMPLETE")
print("=" * 65)
print(metrics_df.sort_values(["Market", "MAE"]).to_string(index=False))
print(f"\nReports saved to: {OUT.resolve()}")
