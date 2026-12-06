import numpy as np
import pandas as pd
from pathlib import Path
from lightgbm import LGBMRegressor

BASE = Path("data/market-intelligence/historical-training/arecanut")
SOURCE = BASE / "karnataka_arecanut_monthly.csv"
SERIES_SOURCE = BASE / "cross_market_backtest/cross_market_predictions.csv"

OUT = BASE / "change_model_validation"
OUT.mkdir(parents=True, exist_ok=True)

KEYS = ["Market", "Variety", "Grade"]
START = pd.Period("2023-08", freq="M")
END = pd.Period("2025-07", freq="M")
TEST_MONTHS = pd.period_range(START, END, freq="M")

FEATURES = [
    "Market_Code", "Variety_Code", "Grade_Code",
    "Month_Sin", "Month_Cos", "Year_Index",
    "Previous_Price", "Previous_Observations",
    "Previous_StdDev", "Price_Relative_3",
    "Return_Lag_1", "Return_Lag_2", "Return_Lag_3",
    "Return_Lag_6", "Return_Lag_12",
    "Return_Mean_3", "Return_Mean_6", "Return_Mean_12",
    "Return_Std_3", "Return_Std_6", "Return_Std_12"
]

CONFIG = {
    "n_estimators": 100,
    "learning_rate": 0.03,
    "num_leaves": 7,
    "max_depth": 3,
    "min_child_samples": 30,
    "reg_lambda": 10
}

print("Loading historical data...")

hist = pd.read_csv(SOURCE)
reference = pd.read_csv(SERIES_SOURCE)

for column in KEYS:
    hist[column] = hist[column].fillna("Unknown").astype(str)
    reference[column] = reference[column].fillna("Unknown").astype(str)

selected = reference[KEYS].drop_duplicates()

print("Selected series:", len(selected))

if len(selected) != 22:
    raise RuntimeError(
        f"Expected 22 development series; found {len(selected)}. "
        "Stopping to avoid changing the evaluation population."
    )

hist["Period"] = pd.PeriodIndex(
    hist["Year"].astype(str)
    + "-"
    + hist["Month"].astype(str).str.zfill(2),
    freq="M"
)

hist = hist.merge(selected, on=KEYS, how="inner")

panels = []

for key, group in hist.groupby(KEYS, sort=False):
    group = group.sort_values("Period").drop_duplicates(
        "Period", keep="last"
    )

    calendar = pd.period_range(
        group["Period"].min(),
        group["Period"].max(),
        freq="M"
    )

    group = group.set_index("Period").reindex(calendar)
    group.index.name = "Period"

    for column, value in zip(KEYS, key):
        group[column] = value

    panels.append(group.reset_index())

data = pd.concat(panels, ignore_index=True)
data = data.sort_values(KEYS + ["Period"]).reset_index(drop=True)

g = data.groupby(KEYS, sort=False)

data["Target_Change_Pct"] = (
    g["Mean_Modal_Price"].pct_change(fill_method=None) * 100
)

data["Previous_Price"] = g["Mean_Modal_Price"].shift(1)
data["Previous_Observations"] = g["Observations"].shift(1)
data["Previous_StdDev"] = g["StdDev_Modal_Price"].shift(1)

data["Month"] = data["Period"].dt.month
data["Year_Index"] = data["Period"].dt.year - 2002

data["Month_Sin"] = np.sin(2 * np.pi * data["Month"] / 12)
data["Month_Cos"] = np.cos(2 * np.pi * data["Month"] / 12)

for lag in [1, 2, 3, 6, 12]:
    data[f"Return_Lag_{lag}"] = (
        g["Target_Change_Pct"].shift(lag)
    )

for window in [3, 6, 12]:
    data[f"Return_Mean_{window}"] = (
        g["Target_Change_Pct"]
        .transform(lambda x: x.shift(1).rolling(window).mean())
    )

    data[f"Return_Std_{window}"] = (
        g["Target_Change_Pct"]
        .transform(lambda x: x.shift(1).rolling(window).std())
    )

data["Price_Relative_3"] = (
    data["Previous_Price"]
    / g["Mean_Modal_Price"].transform(
        lambda x: x.shift(1).rolling(3).mean()
    ) - 1
) * 100

for column in KEYS:
    data[column + "_Code"] = pd.Categorical(
        data[column]
    ).codes

# Check that the intended 22 series have complete holdout months
# and at least 60 historical observations before the holdout.
eligible = []

for key, group in data.groupby(KEYS):
    dates = set(group["Period"].dropna())
    training_months = sum(period < START for period in dates)

    if all(month in dates for month in TEST_MONTHS) and training_months >= 60:
        eligible.append(key)

if len(eligible) != 22:
    raise RuntimeError(
        f"Expected 22 complete validation series; found {len(eligible)}. "
        "Stopping rather than silently changing the evaluation population."
    )

valid = data.dropna(
    subset=["Target_Change_Pct", "Previous_Price"]
).copy()

print("Validation window:", START, "to", END)
print("Complete eligible series:", len(eligible))
print("Available training rows:", len(valid))

predictions = []

print("\nStarting fixed-configuration rolling validation...")

for i, origin in enumerate(TEST_MONTHS, start=1):
    train = valid[valid["Period"] < origin]
    test = valid[valid["Period"] == origin].copy()

    if len(train) < 100 or test.empty:
        print(f"Skipping {origin}: insufficient training or test data")
        continue

    model = LGBMRegressor(
        **CONFIG,
        random_state=42,
        n_jobs=2,
        verbosity=-1
    )

    model.fit(
        train[FEATURES],
        train["Target_Change_Pct"]
    )

    predicted_change = model.predict(test[FEATURES])

    predicted_price = (
        test["Previous_Price"].to_numpy()
        * (1 + predicted_change / 100)
    )

    for position, (_, row) in enumerate(test.iterrows()):
        predictions.append({
            "Date": str(origin),
            "Market": row["Market"],
            "Variety": row["Variety"],
            "Grade": row["Grade"],
            "Actual": row["Mean_Modal_Price"],
            "Last_Observed": row["Previous_Price"],
            "Predicted_Change_Pct": predicted_change[position],
            "Conservative": predicted_price[position]
        })

    print(
        f"[{i:02d}/{len(TEST_MONTHS)}] {origin} | "
        f"Training rows: {len(train)} | "
        f"Test predictions: {len(test)}"
    )

if not predictions:
    raise RuntimeError("No validation predictions generated.")

result = pd.DataFrame(predictions)

result.to_csv(
    OUT / "change_model_validation_predictions.csv",
    index=False
)

def calculate_metrics(frame, method, prediction_column):
    actual = frame["Actual"].to_numpy()
    forecast = frame[prediction_column].to_numpy()
    error = forecast - actual
    denominator = np.abs(actual) + np.abs(forecast)

    return {
        "Method": method,
        "Predictions": len(frame),
        "MAE": np.mean(np.abs(error)),
        "RMSE": np.sqrt(np.mean(error ** 2)),
        "Bias": np.mean(error),
        "sMAPE": np.mean(
            np.where(
                denominator == 0,
                0,
                200 * np.abs(error) / denominator
            )
        )
    }

comparison = pd.DataFrame([
    calculate_metrics(result, "Last_Observed", "Last_Observed"),
    calculate_metrics(result, "Conservative", "Conservative")
]).sort_values("MAE")

comparison.to_csv(
    OUT / "change_model_validation_comparison.csv",
    index=False
)

series_rows = []

for key, group in result.groupby(KEYS):
    for method, column in [
        ("Last_Observed", "Last_Observed"),
        ("Conservative", "Conservative")
    ]:
        metrics = calculate_metrics(group, method, column)

        series_rows.append({
            "Market": key[0],
            "Variety": key[1],
            "Grade": key[2],
            **metrics
        })

series_comparison = pd.DataFrame(series_rows)

series_comparison.to_csv(
    OUT / "change_model_validation_series.csv",
    index=False
)

pivot = series_comparison.pivot(
    index=KEYS,
    columns="Method",
    values="MAE"
)

wins = int(
    (pivot["Conservative"] < pivot["Last_Observed"]).sum()
)

print("\n=== INDEPENDENT VALIDATION COMPARISON ===")
print(comparison.round(3).to_string(index=False))

print("\n=== SERIES-LEVEL VALIDATION ===")
print(
    series_comparison[
        series_comparison["Method"] == "Conservative"
    ].merge(
        series_comparison[
            series_comparison["Method"] == "Last_Observed"
        ][KEYS + ["MAE"]].rename(
            columns={"MAE": "Baseline_MAE"}
        ),
        on=KEYS
    ).assign(
        Improvement_Rs=lambda x: x["Baseline_MAE"] - x["MAE"]
    ).sort_values(
        "Improvement_Rs", ascending=False
    )[
        KEYS + ["Predictions", "Baseline_MAE", "MAE", "Improvement_Rs"]
    ].round(2).to_string(index=False)
)

print("\nSeries won by Conservative:", wins, "of", len(pivot))
print("Total validation predictions:", len(result))
print("Expected maximum:", 22 * 24)

print("\nSaved files:")
print(OUT / "change_model_validation_predictions.csv")
print(OUT / "change_model_validation_comparison.csv")
print(OUT / "change_model_validation_series.csv")
print("\nOperational forecasting files were not modified.")
