import { configuredTarget } from './adapters/github.ts'

// No network calls, process launches, credentials or host paths in this response.
export function readiness(env = process.env) {
  const target = configuredTarget(env)
  const sonar = !!env.SONAR_TOKEN && (env.SONAR_HOST_URL || 'https://sonarcloud.io').replace(/\/$/, '') === 'https://sonarcloud.io'
  const github = !!env.GITHUB_TOKEN
  return {
    targetConfigured: !!target,
    githubCredentialPresent: github,
    sonarReadConfigured: sonar,
    monitorConfigured: !!target && github && sonar && env.MONITOR_ENABLED === 'true' && env.AUTONOMOUS_WRITES_ENABLED === 'false',
    writesEnabled: false,
    liveChecksPerformed: false,
    blockers: [
      ...(!target ? ['Confirm the separate lab project key and repository mapping.'] : []),
      ...(!github || !sonar ? ['Configure restricted GitHub and SonarQube read access.'] : []),
      'The dashboard cannot publish. A separate one-shot command requires explicit session and revision approval.',
      'Request and output limits apply. Input usage is checked after the call, not capped by the provider.',
    ],
  }
}
