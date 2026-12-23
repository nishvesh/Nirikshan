# Judging evidence and release gates

| Criterion | Reproducible evidence | Still required |
| --- | --- | --- |
| Tirion + SonarQube (25) | [Read-only supervision receipt](proofs.md), [issue adapter](../server/integrations.ts), [gate tests](../tests/adapters.test.ts) | Real lab discovery, verified repair and final official `main` gate |
| Omega (25) | [Workflow](../server/omega/workflow.ts), [scheduler tests](../tests/scheduler.test.ts), [SIGKILL harness](../scripts/crash-recovery.ts) | Live provider proof, uninterrupted authorized run |
| Integration (20, tie-breaker) | [Maintenance composition](../server/omega/maintenance.ts), [line proposal tests](../tests/tirion.test.ts), [offline publisher tests](../tests/lab.test.ts), [handoff tests](../tests/crew.test.ts) | Link a genuine issue → task → session → candidate SHA → isolated tests → draft → exact check → report |
| Trust (20) | [Security](security.md), [API tests](../tests/api.test.ts), [recovery](recovery.md) | Confirm worker isolation, independent review and branch protections |
| Demo (10) | [Timed script](demo-script.md) | Record and verify a video under three minutes |

## Official repository administrator checklist

The local [workflow](../.github/workflows/quality.yml) is not a remote result. It intentionally fails closed until the administrator activates scanning.

- [ ] Confirm the project was created during the event. Check the genuine event gate. Do not weaken it or dismiss issues as a substitute for fixing them.
- [ ] Review the workflow, scanner properties, trusted branch settings and actions pinned by SHA. Create the `sonar-reviewed` environment **with required reviewers**, protect against self-approval, and restrict deployments to reviewed refs. Store a project-scoped `SONAR_TOKEN` only there. Never authorize a fork, untrusted workflow change or unreviewed scanner configuration to receive it.
- [ ] Coordinate the change from automatic analysis to CI with the owner. Only then set `NIRIKSHAN_SONAR_CI_ENABLED=true`. Check that the plan supports the requested analysis types. Unavailable analysis is not a pass.
- [ ] Require `verify`, `sonar`, the genuine Sonar check and human review on the base. Review the `masterp` PR. Match `sonar-revision` artifact SHA and compute-engine task ID to the actual analysis and gate. Confirm LCOV import. A task ID is not an analysis ID.
- [ ] After human merge, independently verify the resulting `main` SHA and passing quality gate. Record links to the actual run, checks and analysis.

## Submission packet

- [ ] Confirm public visibility, contributor rights, owner-approved license, eligibility dates and feedback form.
- [ ] Attach reviewed run evidence and the independent recovery clip. Mark the fixture visibly. Never publish `.env`, runtime databases, raw provider responses or unreviewed logs.
- [ ] Verify the demo link and duration. Obtain human approval for [both social posts](social-posts.md); include both published URLs and all required tags.
