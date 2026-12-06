# KRUSHIK AI - Project Instructions

You are working on KRUSHIK AI, an India-wide agricultural
market intelligence platform.

## Product
- Farmers, traders, FPOs and administrators.
- Mandi prices and historical price analysis.
- 7, 15 and 30-day price forecasts.
- Multilingual AI farmer assistant.
- Buyer discovery and price alerts.

## Architecture
- Mobile: React Native + Expo + TypeScript.
- Web: Next.js + TypeScript.
- Backend: NestJS.
- AI: Python + FastAPI.
- Local development first.
- Use open-source dependencies where practical.

## Engineering rules
- Use TypeScript strict mode.
- Reuse shared types and Zod schemas.
- Keep UI, API and business logic separate.
- Never hardcode real mandi prices.
- Every price must have source, unit and reported date.
- Mark demo data clearly.
- Do not expose secrets in source code.
- Never expose Ollama or databases publicly.
- Build accessible, responsive interfaces.
- Support offline-first farmer workflows.
- Add loading, empty, error and offline states.
- Do not install large AI models without approval.
- Do not introduce remote-server dependencies.
