# Local development

1. Install Node.js 22 LTS, pnpm, Git and Python 3.12.
2. Run `pnpm install` from the project root.
3. Run `pnpm dev:mobile` for Expo.
4. Run `pnpm dev:web` for Next.js.
5. Run `pnpm dev:api` for NestJS.
6. Create a Python venv inside services/ai-assistant using uv:
   ```
   cd services/ai-assistant
   uv venv .venv --python 3.12
   uv pip install -r requirements.txt
   ```
   Note: Use `uv` instead of `pip` directly — pip is affected by a macOS 26
   compatibility bug where platform.mac_ver() returns empty strings, crashing
   pip's truststore SSL module.
7. Activate the venv and run `pnpm dev:ai`.

Keep all development services bound to localhost until
authentication and security controls are implemented.
