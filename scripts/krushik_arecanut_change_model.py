import numpy as np
import pandas as pd
from pathlib import Path
from lightgbm import LGBMRegressor

BASE = Path("data/market-intelligence/historical-training/arecanut")
OUT = BASE / "change_model_backtest"
OUT.mkdir(parents=True, exist_ok=True)

KEYS = ["Market", "Variety", "Grade"]

pred = pd.read_csv(
    BASE / "cross_market_backtest/cross_market_predictions.csv"
)
hist = pd.read_csv(BASE / "karnataka_arecanut_monthly.csv")

pred["Period"] = pd.PeriodIndex(pred["Date"], freq="M")

hist["Period"] = pd.PeriodIndex(
    hist["Year"].astype(str)
    + "-"
    + hist["Month"].astype(str).str.zfill(2),
    freq="M"
)

# Restrict the experiment to the same 22 previously evaluated series.
selected = pred[KEYS].drop_duplicates()

hist = hist.merge(selected, on=KEYS, how="inner")
hist = hist[hist["Mean_Modal_Price"] > 0].copy()

# Build continuous monthly calendars separately for each series.
panels = []

for key, group in hist.groupby(KEYS):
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

price = data["Mean_Modal_Price"]

# Target: percentage movement from previous calendar month.
data["Target_Change_Pct"] = (
    g["Mean_Modal_Price"].pct_change(fill_method=None) * 100
)

# Features use only information available before the forecast month.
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

# Stable categorical codes for the selected series.
for column in KEYS:
    data[column + "_Code"] = pd.Categorical(
        data[column]
    ).codes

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

# LightGBM supports missing feature values natively.
# Require only a valid training target and previous monthly price.
valid = data.dropna(
    subset=["Target_Change_Pct", "Previous_Price"]
).copy()

test = pred.dropna(
    subset=["Actual", "Last_Observed", "LGBM_Base",
            "LGBM_CrossMarket"]
).copy()

test = test.sort_values(["Period"] + KEYS)

results = []

origins = sorted(test["Period"].unique())

print("Selected series:", len(selected))
print("Evaluation origins:", len(origins))
print("Training percentage-change model...")

for i, origin in enumerate(origins, start=1):

    train = valid[valid["Period"] < origin]
    current = test[test["Period"] == origin].copy()

    lookup = valid[valid["Period"] == origin]

    current = current.merge(
        lookup[KEYS + FEATURES],
        on=KEYS,
        how="inner"
    )

    if len(train) < 100 or current.empty:
        continue

    model = LGBMRegressor(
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

    model.fit(
        train[FEATURES],
        train["Target_Change_Pct"]
    )

    predicted_change = model.predict(current[FEATURES])

    current["LGBM_Change"] = (
        current["Previous_Price"]
        * (1 + predicted_change / 100)
    )

    for _, row in current.iterrows():
        results.append({
            "Date": str(origin),
            "Market": row["Market"],
            "Variety": row["Variety"],
            "Grade": row["Grade"],
            "Actual": row["Actual"],
            "Last_Observed": row["Last_Observed"],
            "LGBM_Base": row["LGBM_Base"],
            "LGBM_CrossMarket": row["LGBM_CrossMarket"],
            "LGBM_Change": row["LGBM_Change"]
        })

    if i % 12 == 0:
        print(f"Completed {i}/{len(origins)} origins")

result = pd.DataFrame(results)

if result.empty:
    raise RuntimeError("No predictions generated. Check data alignment.")

result.to_csv(OUT / "change_model_predictions.csv", index=False)

methods = [
    "Last_Observed",
    "LGBM_Base",
    "LGBM_CrossMarket",
    "LGBM_Change"
]

summary = []

for method in methods:
    error = result[method] - result["Actual"]

    summary.append({
        "Method": method,
        "Predictions": len(result),
        "MAE": np.abs(error).mean(),
        "RMSE": np.sqrt(np.mean(error ** 2)),
        "Bias": error.mean(),
        "sMAPE": (
            200 * np.abs(error)
            / (np.abs(result[method]) + np.abs(result["Actual"]))
        ).mean()
    })

summary = pd.DataFrame(summary).sort_values("MAE")
summary.to_csv(OUT / "change_model_comparison.csv", index=False)

print("\n=== MODEL COMPARISON ===")
print(summary.round(3).to_string(index=False))

print("\nPredictions generated:", len(result))
print("Saved reports:", OUT)
print("Existing operational forecasting files were not modified.")
