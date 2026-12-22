# Nirikshan

Nirikshan is an autonomous repository-maintenance workspace with a React UI, Express API, SQLite persistence, and adapter surfaces for GitHub, SonarQube Cloud, Tirion, and Future AGI Omega.

## Frontend experience

The site opens with an animated project introduction covering repository signals, the four-agent workflow, safety boundaries, integrations, and FAQs. Use **Get started** to enter the light sage-and-coral workspace, with overview, agent control, issue queue, repositories, recovery, and print-based reports. The chevron control expands or collapses the sidebar; session history is searchable with **Ctrl/⌘ K** and sessions can be deleted after confirmation (active tasks must finish first). The layouts adapt for mobile devices. Sign-in, GitHub authentication, and sign-out remain frontend previews until authentication is connected.

## Run locally

```bash
npm install
npm run dev
npm run server
```

Open `http://localhost:5173`. The API listens on `http://127.0.0.1:3001`.

## ngrok frontend preview

For a frontend-only public preview, run Vite with `NGROK_FRONTEND_ONLY=1` and `NGROK_HOST=<exact-ngrok-hostname>`, then forward the Vite port with `ngrok http 5173`. This disables the `/api` proxy and only allows the specified ngrok hostname; the workspace backend features will not be available through that preview. Share the public URL only with intended viewers.

## Environment

Copy `.env.example` to `.env` and configure only integrations you are authorized to use:

- `GITHUB_TOKEN`: GitHub personal access or app token.
- `SONAR_TOKEN`: SonarQube Cloud bearer token.
- `SONAR_HOST_URL`: Defaults to `https://sonarcloud.io`.
- `OMEGA_API_URL`: Omega server URL.
- `OMEGA_SERVER_TOKEN`: Omega server bearer token.
- `OMEGA_MODEL`: Optional model selector.
- `TIRION_BIN`: Tirion executable name or absolute path.

Never commit `.env` or paste credentials into source.

## Integration status

The UI reports missing external configuration and does not fabricate successful integrations.

- GitHub repository discovery is real when `GITHUB_TOKEN` is configured.
- SonarQube issue import is real when `SONAR_TOKEN` and a project key are configured.
- Omega health is checked through `OMEGA_API_URL`.
- Tirion availability is checked through `TIRION_BIN --version`.
- Repairs and pull requests require separate authorization and are not reported as completed automatically.

Official resources:

- Omega: https://github.com/future-agi/omega
- Tirion: https://github.com/tirioncode/tirion
- SonarQube Cloud: https://docs.sonarsource.com/sonarqube-cloud/
- GitHub API: https://docs.github.com/en/rest

## Persistence

SQLite stores sessions, agent tasks, events, issues, and pull-request records. Database location defaults to `data/nirikshan.db`.

## Safety

Nirikshan does not automatically merge pull requests or execute repository scripts on the host. External writes require explicit integration and authorization.
