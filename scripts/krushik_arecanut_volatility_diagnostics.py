import numpy as np
import pandas as pd
from pathlib import Path

BASE = Path("data/market-intelligence/historical-training/arecanut")

PREDICTIONS = (
    BASE / "cross_market_backtest/cross_market_predictions.csv"
)
HISTORY = BASE / "karnataka_arecanut_monthly.csv"

OUT = BASE / "cross_market_backtest/volatility_diagnostics"
OUT.mkdir(parents=True, exist_ok=True)

KEYS = ["Market", "Variety", "Grade"]

METHODS = [
    "Last_Observed",
    "Mean_3",
    "LGBM_Base",
    "LGBM_CrossMarket"
]

print("Loading existing predictions and historical data...")

pred = pd.read_csv(PREDICTIONS)
history = pd.read_csv(HISTORY)

pred["Period"] = pd.PeriodIndex(pred["Date"], freq="M")

history["Period"] = pd.PeriodIndex(
    history["Year"].astype(str)
    + "-"
    + history["Month"].astype(str).str.zfill(2),
    freq="M"
)

history = history[
    history["Mean_Modal_Price"].notna()
    & (history["Mean_Modal_Price"] > 0)
].copy()

history = (
    history.groupby(KEYS + ["Period"])["Mean_Modal_Price"]
    .mean()
    .reset_index()
)

# Attach historical conditions using only months before
# each forecast origin.
diagnostics = []

for _, row in pred.iterrows():

    key_filter = (
        (history["Market"] == row["Market"])
        & (history["Variety"] == row["Variety"])
        & (history["Grade"] == row["Grade"])
        & (history["Period"] < row["Period"])
    )

    past = (
        history.loc[key_filter]
        .sort_values("Period")
        .set_index("Period")["Mean_Modal_Price"]
    )

    # Require six consecutive calendar months for volatility.
    six_months = pd.period_range(
        row["Period"] - 6,
        row["Period"] - 1,
        freq="M"
    )

    recent = past.reindex(six_months)

    if recent.notna().all() and recent.mean() > 0:
        volatility_cv = (
            recent.std(ddof=0) / recent.mean()
        ) * 100
    else:
        volatility_cv = np.nan

    # Three-month price movement, using only past observations.
    trend_periods = [
        row["Period"] - 4,
        row["Period"] - 1
    ]

    trend_values = past.reindex(trend_periods)

    if (
        trend_values.notna().all()
        and trend_values.iloc[0] > 0
    ):
        trend_pct = (
            (trend_values.iloc[1] / trend_values.iloc[0]) - 1
        ) * 100
    else:
        trend_pct = np.nan

    if pd.isna(volatility_cv):
        volatility_regime = "Insufficient_History"
    elif volatility_cv < 5:
        volatility_regime = "Low_Volatility"
    elif volatility_cv < 10:
        volatility_regime = "Moderate_Volatility"
    else:
        volatility_regime = "High_Volatility"

    if pd.isna(trend_pct):
        trend_regime = "Insufficient_History"
    elif trend_pct > 2:
        trend_regime = "Rising"
    elif trend_pct < -2:
        trend_regime = "Falling"
    else:
        trend_regime = "Stable"

    diagnostics.append({
        "Volatility_CV_Pct": volatility_cv,
        "Trend_3M_Pct": trend_pct,
        "Volatility_Regime": volatility_regime,
        "Trend_Regime": trend_regime
    })

conditions = pd.DataFrame(diagnostics, index=pred.index)
df = pd.concat([pred, conditions], axis=1)

for method in METHODS:
    df[method + "_Abs_Error"] = (
        df[method] - df["Actual"]
    ).abs()

df.to_csv(
    OUT / "volatility_predictions.csv",
    index=False
)

def summarize(group_column, filename):

    rows = []

    for regime, group in df.groupby(
        group_column, dropna=False
    ):

        for method in METHODS:
            valid = group.dropna(
                subset=["Actual", method]
            )

            if len(valid) == 0:
                continue

            error = (
                valid[method] - valid["Actual"]
            )

            rows.append({
                "Regime": regime,
                "Method": method,
                "Predictions": len(valid),
                "MAE": valid[
                    method + "_Abs_Error"
                ].mean(),
                "RMSE": np.sqrt(
                    np.mean(error ** 2)
                ),
                "Bias": error.mean()
            })

    result = pd.DataFrame(rows)

    result.to_csv(
        OUT / filename,
        index=False
    )

    print("\n===", group_column, "===")
    print(result.round(2).to_string(index=False))

    return result

volatility = summarize(
    "Volatility_Regime",
    "volatility_regime_comparison.csv"
)

trend = summarize(
    "Trend_Regime",
    "trend_regime_comparison.csv"
)

# Identify difficult market-variety combinations.
series = (
    df.groupby(KEYS)
    .agg(
        Predictions=("Actual", "size"),
        Last_MAE=("Last_Observed_Abs_Error", "mean"),
        Base_LGBM_MAE=("LGBM_Base_Abs_Error", "mean"),
        Cross_LGBM_MAE=("LGBM_CrossMarket_Abs_Error", "mean"),
        Cross_Market_Volatility=("Volatility_CV_Pct", "mean")
    )
    .reset_index()
)

series["Cross_vs_Last_MAE_Difference"] = (
    series["Cross_LGBM_MAE"] - series["Last_MAE"]
)

series = series.sort_values(
    "Cross_vs_Last_MAE_Difference",
    ascending=False
)

series.to_csv(
    OUT / "difficult_market_series.csv",
    index=False
)

print("\n=== 10 MOST DIFFICULT SERIES ===")
print(series.head(10).round(2).to_string(index=False))

print("\n=== REGIME COUNTS ===")
print(
    df["Volatility_Regime"]
    .value_counts(dropna=False)
    .to_string()
)

print("\nSaved diagnostic reports in:")
print(OUT)

print("\nNo model was retrained.")
print("No operational forecasting files were modified.")
