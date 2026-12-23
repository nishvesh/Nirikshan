# Nirikshan

Nirikshan is an autonomous repository-maintenance workspace with a React UI, Express API, SQLite persistence, and adapter surfaces for GitHub, SonarQube Cloud, Tirion, and Future AGI Omega.

## Run locally

Use Node 26.15.0. Run `npm ci`, then copy `.env.example` to `.env` and set `NIRIKSHAN_AUTH_SECRET` to a locally generated random secret of at least 32 characters. Do not prefix secrets with `VITE_`. Start `npm run dev` and `npm run server` in separate terminals.

Open `http://localhost:5173` and sign in with the local secret. The API listens on `127.0.0.1:3001`; use Vite's same-origin proxy. Sessions expire after an hour or a server restart. Only `/api/health` is public besides login. The operator must explicitly select an authorized repository before starting a scan.

## Environment

Copy `.env.example` to `.env` and configure only integrations you are authorized to use:

- `GITHUB_TOKEN`: restricted read access to the [separate lab](https://github.com/pavannaveen60-collab/nirikshan-maintenance-lab) for discovery. Do not give this process a general-purpose publishing token.
- `SONAR_TOKEN`: SonarQube Cloud read credential. Only `https://sonarcloud.io` is accepted, with redirects disabled.
- `MAINTENANCE_REPOSITORY`, `MAINTENANCE_REPOSITORY_ID`, `MAINTENANCE_BASE_BRANCH`: the lab identity in `.env.example`. The adapter also checks the immutable ID and base branch at GitHub.
- `MAINTENANCE_SONAR_PROJECT_KEY`: exactly `pavannaveen60-collab_nirikshan-maintenance-lab`. Never substitute the submission project.
- `OMEGA_API_URL`: Omega server URL.
- `OMEGA_SERVER_TOKEN`: Omega server bearer token.
- `OMEGA_MODEL`: only `gemini:gemini-3.5-flash-lite` is accepted by the bounded maintenance host. No fallback to a gateway or paid route. The read-only worker makes no model calls.
- `TIRION_BIN`: optional absolute path to the approved Tirion executable. The transport proof defaults to `~/.local/bin/tirion` on this Mac.

Never commit `.env` or paste credentials into source.

## Integration status

The UI reports missing external configuration and does not fabricate successful integrations.

- GitHub repository discovery is real when `GITHUB_TOKEN` is configured.
- The dashboard can request a read-only Scout scan when the target is configured. The web server does **not** yet run the four-agent worker or start an overnight schedule.
- `/api/integrations` checks optional Omega HTTP health and the Tirion executable. These are not proof of a working model connection.
- `npm run proof:tirion` is an opt-in **live** command supervision and resume check. `npm run proof:recovery` uses an **offline** fixture with real process termination and native Omega persistence. See [evidence and limitations](docs/proofs.md).
- `npm run preflight` reports local configuration without network calls, launching a worker or printing secrets. Exit zero means the diagnostic ran, **not** that a run is authorized.
- `npm run worker` remains read-only. The separate [one-shot launcher](scripts/maintenance-once.ts) connects Omega, Tirion, Guardian, a restricted draft publisher and PR checks. It requires independent credentials and explicit session and SHA approval, not just flags. See the [authorization boundary](docs/overnight-run.md). Keep both switches off until separately authorized. No merge operation exists.
- Run `npm test`, `npm run lint`, and `npm run build` for regression tests, lint, server and frontend type checks, and the production frontend bundle.

Official resources:

- Omega: https://github.com/future-agi/omega
- Tirion: https://github.com/tirioncode/tirion
- SonarQube Cloud: https://docs.sonarsource.com/sonarqube-cloud/
- GitHub API: https://docs.github.com/en/rest

## Morning Report modes

The professional report remains the default, with the original Markdown, HTML and print exports. Select a recorded session and open **Morning Roast** for an optional animated, mother-style humorous view of the latest completed scan. Its entertainment-only score uses the recorded Sonar severities (critical/blocker: 40, high: 20, medium/major: 10, low/minor/info: 3; capped at 100). A missing or incomplete scan/severity breakdown makes the score unavailable. No additional model requests, repository writes, quality gate changes or secrets are needed. Sound and Amma’s spoken roast are optional and initiated by the operator. Speech uses only a locally installed English voice, if available.

## Persistence

SQLite stores sessions, agent tasks, events, issues, and pull-request records. Database location defaults to `data/nirikshan.db`. Keep the database and its sidecars, `.omega/`, and `runs/` together and private. Use `npm run coverage` for the test suite and LCOV.

## Operator and submission guides

- [Architecture and evidence flow](docs/architecture.md) · [Security boundaries](docs/security.md)
- [Crash recovery](docs/recovery.md) · [Overnight run prerequisites](docs/overnight-run.md)
- [Judging evidence and CI setup](docs/judging-evidence.md) · [Demo script](docs/demo-script.md) · [Draft social posts](docs/social-posts.md)

## Safety

Nirikshan does not automatically merge pull requests or execute repository scripts on the host. External writes require explicit integration and authorization.
