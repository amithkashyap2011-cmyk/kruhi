import warnings
warnings.filterwarnings("ignore")

import json
import numpy as np
import pandas as pd

from pathlib import Path
from lightgbm import LGBMRegressor

BASE = Path("data/market-intelligence/historical-training/arecanut")
INPUT = BASE / "karnataka_arecanut_monthly.csv"
PANEL = BASE / "global_backtest/global_predictions.csv"
OUT = BASE / "cross_market_backtest"

OUT.mkdir(parents=True, exist_ok=True)

START = pd.Period("2018-01", freq="M")
END = pd.Period("2022-12", freq="M")

KEYS = ["Market", "Variety", "Grade"]

print("Loading historical monthly data...")

raw = pd.read_csv(INPUT)
selected = pd.read_csv(PANEL)[KEYS].drop_duplicates()

raw["Period"] = pd.PeriodIndex(
    raw["Year"].astype(str)
    + "-"
    + raw["Month"].astype(str).str.zfill(2),
    freq="M"
)

raw = raw[
    raw["Mean_Modal_Price"].notna()
    & (raw["Mean_Modal_Price"] > 0)
].copy()

# Use the same 22 market-variety-grade series as the
# previous global benchmark.
raw = raw.merge(selected, on=KEYS, how="inner")

# Build a peer-market lookup.
# For each target market, its own price is excluded.
print("Building peer-market historical features...")

peer_lookup = {}

peer_groups = raw.groupby(
    ["Variety", "Grade", "Period"],
    sort=False
)

for (variety, grade, period), group in peer_groups:
    values = group.groupby("Market")["Mean_Modal_Price"].mean()

    for market in values.index:
        other = values.drop(index=market, errors="ignore")

        if len(other):
            peer_lookup[
                (market, variety, grade, period)
            ] = (
                float(other.median()),
                int(len(other))
            )

# Build one monthly panel per selected series.
frames = []

print("Building monthly model features...")

for _, key in selected.iterrows():
    market = key["Market"]
    variety = key["Variety"]
    grade = key["Grade"]

    group = raw[
        (raw["Market"] == market)
        & (raw["Variety"] == variety)
        & (raw["Grade"] == grade)
    ].copy()

    group = (
        group.groupby("Period")["Mean_Modal_Price"]
        .mean()
        .sort_index()
    )

    if len(group) < 60:
        continue

    calendar = pd.period_range(
        group.index.min(),
        group.index.max(),
        freq="M"
    )

    frame = pd.DataFrame(index=calendar)
    frame.index.name = "Period"

    frame["Actual"] = group.reindex(calendar)
    frame["Market"] = market
    frame["Variety"] = variety
    frame["Grade"] = grade

    price = frame["Actual"]

    frame["Lag_1"] = price.shift(1)
    frame["Lag_2"] = price.shift(2)
    frame["Lag_3"] = price.shift(3)
    frame["Lag_6"] = price.shift(6)
    frame["Lag_12"] = price.shift(12)

    past = price.shift(1)

    frame["Rolling_Mean_3"] = (
        past.rolling(3, min_periods=1).mean()
    )
    frame["Rolling_Mean_6"] = (
        past.rolling(6, min_periods=2).mean()
    )
    frame["Rolling_Mean_12"] = (
        past.rolling(12, min_periods=3).mean()
    )
    frame["Rolling_Std_3"] = (
        past.rolling(3, min_periods=2).std()
    )
    frame["Rolling_Std_6"] = (
        past.rolling(6, min_periods=3).std()
    )

    frame["Month_Sin"] = np.sin(
        2 * np.pi * calendar.month / 12
    )
    frame["Month_Cos"] = np.cos(
        2 * np.pi * calendar.month / 12
    )

    frame["Time_Index"] = (
        calendar.year * 12 + calendar.month
    )

    peer1 = []
    peer2 = []
    peer_count = []

    for period in calendar:
        p1 = period - 1
        p2 = period - 2

        item1 = peer_lookup.get(
            (market, variety, grade, p1)
        )
        item2 = peer_lookup.get(
            (market, variety, grade, p2)
        )

        peer1.append(
            item1[0] if item1 else np.nan
        )
        peer2.append(
            item2[0] if item2 else np.nan
        )
        peer_count.append(
            item1[1] if item1 else 0
        )

    frame["Peer_Median_Lag_1"] = peer1
    frame["Peer_Median_Lag_2"] = peer2
    frame["Peer_Market_Count"] = peer_count

    frame["Peer_Momentum"] = (
        frame["Peer_Median_Lag_1"]
        - frame["Peer_Median_Lag_2"]
    )

    frame["Target_Peer_Gap"] = (
        frame["Lag_1"]
        - frame["Peer_Median_Lag_1"]
    )

    frame["Period"] = calendar
    frames.append(frame.reset_index(drop=True))

data = pd.concat(frames, ignore_index=True)

BASE_FEATURES = [
    "Market", "Variety", "Grade",
    "Lag_1", "Lag_2", "Lag_3", "Lag_6", "Lag_12",
    "Rolling_Mean_3", "Rolling_Mean_6",
    "Rolling_Mean_12", "Rolling_Std_3",
    "Rolling_Std_6", "Month_Sin", "Month_Cos",
    "Time_Index"
]

PEER_FEATURES = BASE_FEATURES + [
    "Peer_Median_Lag_1",
    "Peer_Median_Lag_2",
    "Peer_Market_Count",
    "Peer_Momentum",
    "Target_Peer_Gap"
]

# Keep categorical values consistent between training
# and prediction datasets.
for column in ["Market", "Variety", "Grade"]:
    categories = sorted(data[column].dropna().unique())
    data[column] = pd.Categorical(
        data[column],
        categories=categories
    )

def last_observed(history):
    values = history.dropna()

    if len(values) == 0:
        return np.nan

    return float(values.iloc[-1])

def mean_last_three(history):
    values = history.dropna().tail(3)

    if len(values) == 0:
        return np.nan

    return float(values.mean())

def metrics(actual, predicted):
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    error = predicted - actual

    denominator = (
        np.abs(actual) + np.abs(predicted)
    )

    smape = np.mean(
        np.divide(
            200 * np.abs(error),
            denominator,
            out=np.zeros_like(error),
            where=denominator != 0
        )
    )

    return {
        "Predictions": int(len(actual)),
        "MAE": float(np.mean(np.abs(error))),
        "RMSE": float(np.sqrt(np.mean(error ** 2))),
        "sMAPE": float(smape)
    }

def make_model():
    return LGBMRegressor(
        objective="regression",
        n_estimators=150,
        learning_rate=0.03,
        num_leaves=15,
        max_depth=5,
        min_child_samples=20,
        reg_lambda=5,
        random_state=42,
        n_jobs=2,
        verbosity=-1
    )

predictions = []

origins = pd.period_range(
    START,
    END,
    freq="M"
)

print("\nStarting chronological monthly backtest...")
print("Development period:", START, "to", END)
print("Forecast origins:", len(origins))
print("Selected series:", data[KEYS].drop_duplicates().shape[0])

for number, origin in enumerate(origins, start=1):

    train = data[
        (data["Period"] < origin)
        & data["Actual"].notna()
    ].copy()

    test = data[
        (data["Period"] == origin)
        & data["Actual"].notna()
    ].copy()

    if len(train) < 200 or len(test) == 0:
        continue

    # Use identical training observations for both models.
    common_train = train.dropna(
        subset=["Actual"]
    )

    common_test = test.copy()

    # Model A: no cross-market features.
    model_a = make_model()
    model_a.fit(
        common_train[BASE_FEATURES],
        common_train["Actual"]
    )

    # Model B: cross-market features included.
    model_b = make_model()
    model_b.fit(
        common_train[PEER_FEATURES],
        common_train["Actual"]
    )

    common_test["LGBM_Base"] = model_a.predict(
        common_test[BASE_FEATURES]
    )

    common_test["LGBM_CrossMarket"] = model_b.predict(
        common_test[PEER_FEATURES]
    )

    # Baselines use only observations strictly before origin.
    for idx, row in common_test.iterrows():
        history = data[
            (data["Market"] == row["Market"])
            & (data["Variety"] == row["Variety"])
            & (data["Grade"] == row["Grade"])
            & (data["Period"] < origin)
        ].sort_values("Period")["Actual"]

        common_test.loc[idx, "Last_Observed"] = (
            last_observed(history)
        )

        common_test.loc[idx, "Mean_3"] = (
            mean_last_three(history)
        )

    common_test["Date"] = str(origin)

    predictions.append(
        common_test[
            [
                "Date", "Market", "Variety", "Grade",
                "Actual", "Last_Observed", "Mean_3",
                "LGBM_Base", "LGBM_CrossMarket",
                "Peer_Median_Lag_1",
                "Peer_Market_Count"
            ]
        ].copy()
    )

    if number % 6 == 0:
        print(
            f"Completed {number}/{len(origins)} origins"
            f" | {origin}"
            f" | training rows: {len(train)}"
            f" | test rows: {len(test)}"
        )

if not predictions:
    raise RuntimeError(
        "No forecast predictions generated. "
        "Check historical coverage and training data."
    )

result = pd.concat(predictions, ignore_index=True)

result.to_csv(
    OUT / "cross_market_predictions.csv",
    index=False
)

methods = [
    "Last_Observed",
    "Mean_3",
    "LGBM_Base",
    "LGBM_CrossMarket"
]

comparison = []

for method in methods:
    valid = result[
        result["Actual"].notna()
        & result[method].notna()
    ]

    row = {"Method": method}
    row.update(
        metrics(valid["Actual"], valid[method])
    )
    comparison.append(row)

comparison = pd.DataFrame(comparison)

comparison.to_csv(
    OUT / "cross_market_model_comparison.csv",
    index=False
)

# Paired evaluation: all methods on exactly the same rows.
paired = result.dropna(
    subset=["Actual"] + methods
).copy()

paired_comparison = []

for method in methods:
    row = {"Method": method}
    row.update(
        metrics(paired["Actual"], paired[method])
    )
    paired_comparison.append(row)

paired_comparison = pd.DataFrame(
    paired_comparison
)

paired_comparison.to_csv(
    OUT / "cross_market_paired_comparison.csv",
    index=False
)

# Per-series comparison.
series_results = []

for key, group in paired.groupby(KEYS):
    base_mae = np.mean(
        np.abs(group["Actual"] - group["LGBM_Base"])
    )
    peer_mae = np.mean(
        np.abs(group["Actual"] - group["LGBM_CrossMarket"])
    )

    series_results.append({
        "Market": key[0],
        "Variety": key[1],
        "Grade": key[2],
        "Predictions": len(group),
        "Base_LGBM_MAE": base_mae,
        "CrossMarket_LGBM_MAE": peer_mae,
        "MAE_Improvement_Pct": (
            (base_mae - peer_mae) / base_mae * 100
            if base_mae else np.nan
        )
    })

series_results = pd.DataFrame(series_results)

series_results.to_csv(
    OUT / "cross_market_series_comparison.csv",
    index=False
)

summary = {
    "experiment": "Arecanut cross-market LightGBM development",
    "development_start": str(START),
    "development_end": str(END),
    "forecast_origins": int(result["Date"].nunique()),
    "series": int(result[KEYS].drop_duplicates().shape[0]),
    "predictions": int(len(result)),
    "paired_predictions": int(len(paired)),
    "metrics_all": comparison.to_dict(orient="records"),
    "metrics_paired": paired_comparison.to_dict(orient="records"),
    "series_where_cross_market_wins": int(
        (series_results["MAE_Improvement_Pct"] > 0).sum()
    ),
    "series_where_base_model_wins": int(
        (series_results["MAE_Improvement_Pct"] < 0).sum()
    ),
    "note": (
        "Development evaluation only. The 22-series panel was "
        "selected using later historical coverage. Not an "
        "independent final validation or deployment result."
    )
}

with open(
    OUT / "cross_market_backtest_summary.json",
    "w"
) as f:
    json.dump(summary, f, indent=2)

print("\n=== CROSS-MARKET MODEL COMPARISON ===")
print(comparison.to_string(index=False))

print("\n=== PAIRED COMPARISON ===")
print(paired_comparison.to_string(index=False))

print("\n=== SERIES RESULTS ===")
print(
    series_results.sort_values(
        "MAE_Improvement_Pct",
        ascending=False
    ).to_string(index=False)
)

print("\nCross-market wins:",
      summary["series_where_cross_market_wins"])

print("Base LightGBM wins:",
      summary["series_where_base_model_wins"])

print("\nSaved reports in:")
print(OUT)

print("\nExisting operational forecasting files were not modified.")
