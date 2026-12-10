# Phase 5 dashboard validation

## Audited UI

- Web dashboard shell and home page: `apps/web/src/app/page.tsx`, `apps/web/src/components/AgriShell.tsx`.
- Market history: `apps/web/src/app/HistoricalTrends.tsx`, API proxy `apps/web/src/app/api/market-intelligence/route.ts`.
- Verified market list and admin detail: `/api/market-intelligence/prices`, `apps/web/src/app/admin/verification/page.tsx`, and superadmin market panels.
- Forecast visuals: `apps/web/src/components/PricePredictionChart.tsx`, `ForecastMetricTooltip.tsx`; trader dashboard `TraderDeskClient.tsx`.
- Mobile mandi and market analytics: `apps/mobile/src/screens/MandisScreen.tsx`, `apps/mobile/src/components/MarketAnalyticsUi.tsx`.
- AI interface: `apps/mobile/src/screens/AiAssistantScreen.tsx`.

## Data-source and state check

| UI area | Current data behaviour | Validation result |
|---|---|---|
| Market list | Live API route proxies verified rows with source, date, unit and status fields | Contract is partially usable; missing row-level statistic is a blocker for explicit comparison/analytics |
| Historical chart | API groups modal prices by period; the UI reports limited-history states | Date filters exist, but API points omit unit and market/variety/source identity required for safe series comparisons |
| Dashboard metrics | Some panels calculate from fetched rows; several dashboard/marketplace views also contain embedded sample listings | Must label sample content DEMO and exclude it from live totals/training; no shared summary endpoint or single filtered calculation source was verified |
| Forecast chart | Horizons include Day 1/3/week and monthly; local monthly fallback derives values from recent movement | Not validated as production output. Forecast status is BLOCKED per Phase 4 reports; UI data does not consistently carry governance/model evidence |
| Filters | Commodity, market and date parameters exist across list/trends routes | Not proven to update all dependent cards/charts/tables as one shared filter state |
| Source links | Price list includes `sourceUrl`; history aggregate omits it | Row detail can link to source where provided; chart points need provenance metadata |
| Empty/loading/error/stale states | Some screens expose empty/error/history notices | Complete cross-screen state coverage and responsive automated tests were not validated |

## Integration status

No existing dashboard component was changed in this phase. The central dashboard and associated UI/API files had pre-existing user edits before work began, so modifying them would mix Phase 5 changes with unrelated work. The shared canonical contract was added in `packages/types/src/market-intelligence.ts`, with a calculation that only uses VERIFIED PRODUCTION records matching statistic, currency, unit, identity and date filters. Empty compatible data yields an explicit UNAVAILABLE summary.

Accordingly, this is an audit and contract foundation, not completed live dashboard integration. A clean follow-up must map API responses into the canonical contract, remove model-like local forecast fallbacks from production views, and wire the existing visual components without changing their styling.

## Runtime data

Phase 4B reports 0 observations (0 verified, 0 unverified, 0 quarantined). Phase 4D reports 0 training examples. Therefore latest price, previous comparable price, changes, coverage and quarantine counts are unavailable from Phase 4 evidence. No market card or chart should show a numeric value sourced from those empty datasets.
