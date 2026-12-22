# From a finding to a decision

The dashboard requests a manual read-only scan. Express authenticates the operator, resolves the authorized lab by immutable ID, and checks its base again after pagination. It stores scoped observations, not an assertion that Sonar analyzed that SHA. Starting a dashboard session is not starting a worker.

The independent [scheduler](../server/omega/scheduler.ts) lets Omega evaluate 10-minute due epochs within a 390-minute window. SQLite stores the queue, claims, backoff and completion times. A process wake-up is not a new epoch. The [monitor](../server/omega/monitor.ts) records the mode at the first wake and refuses to promote a read-only session to maintenance.

| Responsibility | Evidence and authority |
| --- | --- |
| Scout | [Policy](../server/domain/maintenance.ts) strips issue prose, rejects mixed projects and prioritizes sensitive issues for people. A task binds a finding to a base and policy version. |
| Repair Engineer | [Tirion adapter](../server/adapters/repair.ts) requests one JSON line over stdin via Omega Core. The returned line, never a fallback edit, supplies the candidate. A private bare Git store contains the objects. |
| Quality Guardian | [Sandbox](../server/adapters/sandbox.ts) checks parent, numstat, source path, file modes, pinned test hashes and isolated results. The [lab adapter](../server/adapters/lab.ts) compares remote object IDs before creating a new task ref and draft. |
| Morning Analyst | [Brief](../server/reports/brief.ts) links handoffs to session observations. Later PR checks append reviews; a changed head or unavailable verdict blocks earlier approval. [Exports](../server/reports/render.ts) use the same model as the dashboard. |

[Omega Core](../server/omega/workflow.ts) runs native agent steps with one SDK capability per role on a model-backed cycle. Monitor-only cycles use native tool steps with no model or publication capability. Omega Memory stores provenance references, not authorization. The [business ledger](../server/persistence/ledger.ts) is authoritative for operations. The [maintenance host](../server/omega/maintenance.ts) is not exposed by the CLI. Its provider adapter is tested against a mock transport, not live Gemini.

A passing draft check is historical evidence for a specific head, never proof of a merge. A smaller number of observed open findings is not a confirmed fix.
