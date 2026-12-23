# Overnight runbook — authorization required

**On hold.** This document does not authorize a run. No six-hour evidence has been collected. Do not install a wake-up schedule, start a worker or spend model quota as part of setup.

## Safe checks now

Use Node 26.15.0 and the lockfile. Run `npm run preflight`, `npm run lint`, `npm run build`, and `npm run coverage`. Preflight prints only configuration flags and blockers. The tests use temporary stores and simulated time or short-lived child processes. They do not exercise a live maintenance run.

## Before any live run

- Obtain the owner's separate authorization for the specific session and scope. Recheck the lab's exact project, current base analysis, effective ruleset and human reviews. Never change the submission gate.
- Verify the approved no-charge provider route, request and output limits, restricted Tirion subscription receipt, pinned Docker image and isolated test execution from the same worker environment. Input usage is measured after dispatch, not hard-capped. Confirm read-only credentials, separate limited publisher, private state locations and stable power/network. A failed prerequisite stops the launch.
- Freeze the reviewed revision. Record its SHA, operator authorization, session UUID, mode, and UTC start separately from the worker's evidence. Keep this checkout and state unchanged throughout the run.
- The existing `npm run worker -- <session-uuid>` command is **read-only monitoring only**. It requires `MONITOR_ENABLED=true`, `AUTONOMOUS_WRITES_ENABLED=false`, a pending matching session, read credentials and the authorized lab key. Do not use it to claim autonomous remediation. It cannot launch repairs.

## Controlled one-shot contract (not an overnight run)

The separate `maintenance:continuous` script has its own authorization flag, `--authorize-continuous-lab-draft <session-uuid> <full-base-sha> --confirmed-free-tier`. It uses the durable Omega scheduler (10-minute scans, a 390-minute persisted window) and stops on a signal, persisted stop request, deadline or blocked state. Do not run it during setup or validation; it is a supervised, draft-capable launch.

For a **short, read-only trial** use `npm run maintenance:trial -- --authorize-lab-monitor-trial <session-uuid> <full-base-sha> --confirmed-read-only`. It requires `MONITOR_ENABLED=true` and `AUTONOMOUS_WRITES_ENABLED=false`, creates no publisher or model capability, and uses a persisted 30-minute maximum window. It cannot select or fall through to the 390-minute maintenance launcher.

The separate `maintenance:once` npm script accepts exactly `--authorize-lab-draft <session-uuid> <full-base-sha> --confirmed-free-tier` after the npm `--` separator. This is an operator approval to publish one eligible draft, not a dry run. Both safety switches must be explicitly enabled for that process after authorization. Keep the defaults off. Supply `GITHUB_TOKEN` for reads and a distinct lab-only `GITHUB_PUBLISHER_TOKEN` for publication. Keep the latter and the approved free-tier `GEMINI_API_KEY` out of the dashboard environment. Never pass credentials in arguments.

A wake consumes one scheduled epoch. Transient backoff requires re-invoking with the same approval, session and stores at or after the reported retry time. A completed authorization cannot schedule another epoch. A pending or unrelated PR check is not a pass; inspect the real head and both checks before human review. There is no automatic merge. The separate continuous launcher is described above and must not be started without its own authorization.

For a clean baseline, keep the zero-finding report. Wait for a genuine issue introduced by ordinary, independently reviewed lab development. Only demonstrate remediation if the real finding matches the narrow policy; otherwise demonstrate monitoring or human triage. Do not introduce a defect, relax a rule or fabricate an observation for the demo.

## Evidence after an authorized run

Inspect `runs/<session-uuid>/{manifest.json,events.jsonl,report.md,report.html}`. Follow each recorded cycle ID to its own `events.jsonl` and any `receipts/`. Correlate timestamps, attempts, interruptions, remote actions, exact revisions and outcomes. Retain only reviewed sanitized excerpts. A first-to-last duration alone does not prove six continuous unattended hours. Record legitimate monitoring separately from remediation; never fill gaps with artificial activity.
