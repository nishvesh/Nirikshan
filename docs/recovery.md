# Crash recovery

Run `npm run proof:recovery` only as a separate, short offline demonstration. It uses real SIGKILL and native Omega SQLite stores with simulated external services. See [proofs](proofs.md) for the three boundaries and limitations. Do not do this during a judging run.

1. Keep the same business database, Omega state directory, run directory, session UUID, mode, target and revision. Stop competing processes. Never remove a lock or reset an intent to make a retry pass.
2. On restart the scheduler takes the single-host SQLite writer lock, recovers abandoned work, and reuses the epoch. Completed scan records short-circuit remote reads. The workflow resumes from the last synchronous checkpoint, and the ledger reuses existing handoffs.
3. For a lost Tirion response, look for its persisted candidate and session. For a draft, reconcile exactly one open matching task branch, base and head. A closed PR, unexpected branch, ambiguous response or missing receipt requires human investigation. Do not create another PR to resolve uncertainty.
4. Inspect the session manifest, JSONL, per-cycle receipts and report. They are derivatives of the SQLite records. Check that each logical operation has one receipt and no duplicate publication. Recoveries and interruptions are visible, not counted as uninterrupted work.

A dashboard stop asks the worker to finish its bounded operation and stop claiming. SIGINT/SIGTERM pauses the read-only worker for a later restart within the original window. A blocked session is not automatically restarted. Back up SQLite consistently, including uncheckpointed WAL state; copying just the main file while running may lose receipts.
