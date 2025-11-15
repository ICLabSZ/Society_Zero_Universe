# Repository Guidelines

## Project Structure & Module Organization
The platform blends a FastAPI API with a Next.js dashboard. `api/` contains routers, middleware, and exception handlers, while `core/` hosts shared services for execution, experiments, agents, and secrets. Domain engines, adapters, and utilities live in `libs/` (notably `libs/simengine/src` packaged through its `pyproject.toml`). UI code, hooks, and Tailwind primitives sit inside `frontend/`. Replayable transcripts, fixtures, and generated assets reside under `data/` (`data/projects/...`). Tooling plus Docker recipes are stored in `scripts/`.

## Build, Test & Development Commands
- Backend setup: `python -m venv .venv && source .venv/bin/activate && pip install --upgrade pip && pip install --editable libs/simengine fastapi uvicorn[standard] chromadb json-repair networkx`.
- API server: `uvicorn api.main:app --reload --reload-dir api core libs --port 8000` for local development.
- Dashboard work: `cd frontend && pnpm install && pnpm dev` during feature work, `pnpm build && pnpm start` for production smoke tests, and `pnpm lint` before sending a PR.
- Sandbox container: `./scripts/build_custom_image.sh stable` builds the UV-powered environment used by hosted sandboxes.

## Coding Style & Naming Conventions
Python follows Black (4 spaces, snake_case modules) plus `isort` and `flake8`; keep functions type-annotated and colocate schemas beside their routers. TypeScript relies on the default Next/ESLint config—components are PascalCase (`AgentCard.tsx`), hooks camelCase, and feature folders kebab-case. Prefer Tailwind utilities over new CSS, keep reducers in `frontend/app/dashboard/pro/lib`, and store shareable assets in `frontend/public/` or `data/`.

## Testing Guidelines
Use `pytest` for backend logic (`pytest libs/simengine/tests -k schedule`, `pytest api/services/test_agent_sets.py`). Suites are organized with `test_*.py`, so extend the closest module-level suite and keep coverage at or above 80 % on touched files. UI logic checks live in `frontend/app/dashboard/pro/lib/__tests__`; run them via `pnpm dlx ts-node --transpile-only app/dashboard/pro/lib/__tests__/graph-state.test.ts`. Always add regression tests whenever you change execution loops, reducers, or schemas.

## Commit & Pull Request Guidelines
History favors short, action-oriented messages (e.g., “修改api URL前的一个版本”), so keep summaries imperative with optional scope prefixes (`api:`, `frontend:`). Pull requests must link issues, describe expected vs. actual behavior, enumerate validation commands, include UI captures or API samples for visible changes, and wait for green CI before merge.

## Security & Configuration Notes
`core/services/secrets_service.py` centrally defines runtime credentials; never commit real keys and document any new env vars you introduce. Treat `data/projects` artifacts as sanitized fixtures—scrub personal data before adding new ones. When modifying sandbox/container logic, source secrets through `SecretsService.get_env_list` instead of embedding credentials elsewhere.
