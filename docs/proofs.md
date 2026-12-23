# Nirikshan verification record

## Live command supervision — no tools, no editing

Use the approved macOS host with the existing ChatGPT subscription, Tirion `0.6.0.998+810b44006d6a`, Omega CLI `1.9.0` at `/opt/homebrew/bin/omega`, and the locked `@future-agi` packages. Run `npm run proof:tirion` only when three subscription calls are authorized. No Gemini, GitHub or Sonar credential is required. If the invoking process cannot use Tirion's own session store, stop rather than copying a credential or expanding an unattended agent's access.

[`scripts/smoke-tirion.ts`](../scripts/smoke-tirion.ts) creates a disposable fixture and passes its random contents via stdin. Each stage is limited to one model request, 256 output tokens and 45 seconds. `--deny-tool '*'`, `--no-subagents`, `--no-memory-auto-save`, `--shell-sandbox required` and `fail-on-ask` are explicit. The worker checks the effective restrictions, subscription accounting, answer and file after each stage. A successful exit alone does not pass.

1. Direct Tirion establishes the baseline.
2. `omega subagent run` invokes Tirion with a fresh caller alias and captures its internal `sess_` ID.
3. `CommandSubagentRunner` resumes that alias in the same workspace. The follow-up contains no fixture value. Both the recalled value and canonical session ID must match: `--resume-existing` alone could start a fresh conversation.

The successful local receipt for this implementation is `runs/nir-369f76d7-15cb-45ad-8a67-33e655bd9460/proof.json` (2026-12-22 07:40:59–07:41:10 UTC). Each stage used one request and zero tools. The fixture was unchanged. Each new invocation generates its own IDs. This is a transport proof, **not** a repair, a Gemini response or an unattended run. Raw supervisor output is temporary; Tirion manages its own host session storage. Do not publish it.

## Offline four-agent crash regression

Run `npm run proof:recovery`. [`server/omega/workflow.ts`](../server/omega/workflow.ts) uses SDK `agent` and `tool`, Core `defineWorkflow`, four `agentStep` nodes, synchronous `AgentWorkflowRunner` checkpoints, a SQLite workflow store and tool journal. Each role has one capability. The business ledger commits operation intents before effects, validates receipts, and stores handoffs. A separate SQLite-backed Omega Memory log records provenance, not the authority to publish. The per-cycle JSONL file is rebuilt from ordered SQLite events by atomic rename. A single-host SQLite writer lock is released on process death.

[`tests/fixture-crew.ts`](../tests/fixture-crew.ts) is explicitly a test provider with simulated remote effects in another database. It never runs a live repair or publishes a PR. The script kills a child with `SIGKILL` after a simulated Tirion effect, after draft creation and after the Guardian handoff before checkpointing. Each scenario must resume once, report one repair attempt, and return `already-complete` on the next restart. A duplicate external effect causes a primary-key failure. Temporary fixture state is removed. No synthetic run belongs in submission evidence.

## Separate lab and remaining gates

The authorized [lab](https://github.com/pavannaveen60-collab/nirikshan-maintenance-lab) is repository `1506790053`, branch `lab`, initial revision `215088085334c486f5ae0e0fce5b49cf3eb91734`. Its four boundary tests passed on the host and in the pinned, network-disabled non-root Node container. The direct Docker check ran separately from the TypeScript adapter: the parent sandbox allowed the socket for `docker` but not a Node child. A direct Docker pass does not establish worker access.

The operator reported a clean lab baseline, GitHub and Sonar API HTTP 200, gate OK, effective ruleset `30220912` and a passing Guardian Docker check on `9e7b0c8d8a0e95b3f2b3116474df50959b27f4c4`. These are manual infrastructure observations, not a live launcher or PR verification receipt. The automated checks for effective protection, draft publication and PR correlation use offline responses. The approved Gemini selector is `gemini:gemini-3.5-flash-lite`; catalog recognition does not establish worker credentials or quota. No unattended run should start until the live safety checks pass. No change has been made to the submission project's gate.
