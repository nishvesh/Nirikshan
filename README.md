# Nirikshan

Nirikshan is an autonomous repository-maintenance workspace with a React UI, Express API, SQLite persistence, and adapter surfaces for GitHub, SonarQube Cloud, Tirion, and Future AGI Omega.

## Run locally

```bash
npm install
npm run dev
npm run server
```

Open `http://localhost:5173`. The API listens on `http://127.0.0.1:3001`.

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
