# Phase 5 UI, data and training alignment

## Scope and source audit

Audited the current web/mobile source and existing market-intelligence routes. The project has live market API code, but there is no repository-wide canonical contract used by both apps. This phase adds `packages/types/src/market-intelligence.ts` as the canonical observation and summary shape. Integration into existing screens is blocked because the relevant UI and service files have extensive pre-existing uncommitted changes; those files are preserved.

## Component mapping

| UI component | Existing API endpoint | Canonical fields | Database/source | Training feature or target | Validation rule |
|---|---|---|---|---|---|
| Web `HistoricalTrends` / market history | `GET /api/v1/market-intelligence/trends` via web `/api/market-intelligence` | observation date=`periodStart`; modal statistic=`averageModalPrice`; counts=`observationCount`, `verifiedCount`; date filters | `market_prices` joined with `mandis`, `commodities`; verified rows for price aggregates, pending counts reported separately | Forecast input is timestamped verified modal only; do not use aggregated series when row identity/unit is ambiguous | only one statistic/currency/unit per series; API currently omits unit/market/variety identity on grouped points |
| Web market price list and superadmin verification | `GET /api/v1/market-intelligence/prices` and web `/api/market-intelligence/prices` | market, district, state, commodity, variety, priceDate, minimumPrice, maximumPrice, modalPrice, priceUnit, source, sourceUrl, verificationStatus | PostgreSQL `market_prices`; verified status filter | modal target only where source statistic and unit are explicit; retain source ID/date/market/variety | canonical schema requires source, date, verification state, price statistic, INR and explicit or null unit; missing unit is not comparable |
| Mobile `MandisScreen` / `MarketAnalyticsUi` | Existing market-intelligence price API usage; app-specific call path requires runtime contract check | modal/min/max, unit, source and date map to canonical observation | verified market-price API and local cache | same numerical target policy; cached DEMO records excluded | cache must retain verification and data-class metadata; no cross-unit sorting/comparison |
| Web `PricePredictionChart` and trader desk | forecast input assembled by `TraderDeskClient`; monthly forecast API exists at `GET /api/v1/market-intelligence/forecasts/monthly` | forecast horizon/value/model/version/training coverage/evaluation/governance | forecast endpoint/model artifact; historical baseline from verified market observations | target=explicit modal forecast, chronological split, identity and unit match | chart component currently derives missing monthly predictions locally; these must not be represented as model forecasts; governance status is not in chart contract |
| Web market dashboard / `DashboardAnalyticsCharts` | Existing price/trends APIs; no dashboard summary endpoint found in audited routes | `DashboardSummary` from canonical filtered verified records | verified rows in PostgreSQL | no training target; metrics are evaluations over compatible verified observations | zero compatible rows => UNAVAILABLE; consistent filters and compatible currency/unit/statistic required |
| Mobile `AiAssistantScreen` | existing AI assistant service; separate market query is `POST /api/v1/market-intelligence/query` | commodity, market, variety, date, named statistic, amount, currency, unit, source, verification status | database query and/or evidence-indexed sources; current API query response has `priceUnit: null` and does not use RAG | instruction examples use capability explanations, not fabricated observations; RAG corpus stored separately | answer numeric claims only from cited VERIFIED evidence; report unknown unit and abstain when evidence absent |
| Source health / model status | `GET /api/v1/market-intelligence/source-health`; no forecast-governance status endpoint found in the audited controller | verified/pending counts, last date, source health; forecast status fields remain unavailable | PostgreSQL plus optional source-health report | coverage and evaluation metadata only; not a market training row | missing health or governance evidence is shown as unavailable, never green/approved |

## Canonical training boundaries

1. **Numerical forecasting:** only `VERIFIED`, `PRODUCTION` observations; distinct minimum/maximum/modal/average targets; unit/currency/statistic compatibility; stable market and variety; chronological timestamp; source provenance. No example is created from the zero-row Phase 4 dataset.
2. **Agricultural instruction:** capability and agronomy explanations only. Numerical claims require source-linked evidence; instruction examples do not become numerical forecast rows.
3. **RAG knowledge:** separate verified market records, agricultural documents and governance reports with source ID/URL, record ID, date, identity, statistic, unit, currency and verification metadata. Existing Phase 4 RAG adapters already enforce verified retrieval; live indexing is blocked by unavailable Qdrant and an empty verified corpus.

`isTrainingEligible` in the canonical TypeScript module rejects both quarantined/unverified and `DEMO` records. The Phase 4 manifests remain 0 observations and 0 instruction examples; no synthetic market observations are introduced.

## Known contract mismatches requiring a clean integration window

- Backend list rows use `priceDate`; canonical UI uses `observationDate` and requires an explicit `statistic`. A mapper must convert the date and mark source statistic based on verified provenance, not infer one.
- The list endpoint returns `priceUnit`, but missing units remain null. The response envelope's top-level `priceUnit` is always null and cannot be used as row-level evidence.
- Trends returns modal aggregates but does not return unit, market/variety series identity, source URLs or verification status per point. It cannot safely support cross-market or cross-variety comparative charts until enriched.
- Forecast monthly endpoint exists, but the inspected chart has locally derived monthly fallback values. Governance, model/version, training coverage, metrics and uncertainty are not consistently bound to plotted points.
- No dashboard summary, forecast-status or dedicated data-quality endpoint was found in the inspected controller/web API route set.
- Existing relevant frontend, API bootstrap/assistant, forecast and AI package paths are already modified or untracked. This phase did not overwrite or stage them.
