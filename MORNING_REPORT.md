<div align="center">

<img src="./public/nirikshan-logo.webp" alt="Nirikshan logo" width="88" />

# Nirikshan — Morning Report

### **One report. Two personalities. Four languages.**

*Best Morning Report Submission · WeMakeDevs Night Shift Hackathon*

[![No Auto-Merge](https://img.shields.io/badge/Merges-Human%20Review%20Only-16382B?style=flat-square)](#safety--evidence-integrity)
[![Languages](https://img.shields.io/badge/Roast%20Languages-EN%20%7C%20KN%20%7C%20HI%20%7C%20TE-E66249?style=flat-square)](#4-ammas-morning-roast--four-languages)
[![Runtime APIs](https://img.shields.io/badge/Roast%20Engine-100%25%20Local%20%26%20Offline-53665A?style=flat-square)](#4-ammas-morning-roast--four-languages)
[![Status](https://img.shields.io/badge/Final%206h%20Evidence-Pending%20Active%20Run-A87216?style=flat-square)](#7-final-six-hour-maintenance-evidence-pending)

</div>

---

## 1. What Is Nirikshan?

**Nirikshan** (*inspection / watchfulness*) is an autonomous repository-maintenance workspace built for the **WeMakeDevs Night Shift Hackathon**. It connects a **React 19** operator console, an **Express 5** API, and **SQLite** durable persistence with **Future AGI Omega**, **Tirion**, **SonarQube Cloud**, and **GitHub**.

Most overnight tooling produces either a wall of raw logs or vague claims that *"everything is fixed."* Nirikshan takes a stricter approach: every statement in the Morning Report is grounded in recorded session evidence—and **nothing in this system auto-merges code or fabricates a passing check**.

And because developers deserve a report they will actually read with their morning coffee, Nirikshan turns the exact same recorded session evidence into **two distinct experiences**:

1. **Professional Morning Report** — factual, structured, exportable, and review-ready.
2. **Amma's Morning Roast** — an authentic, offline, four-language Indian-mother code review driven directly by the same recorded metrics.

---

## 2. The Professional Morning Report

The default Morning Report is built for engineering review and handoffs. It reads exclusively from recorded session snapshots and persisted events in SQLite (`server/reports/brief.ts`).

| Section | What It Records |
| --- | --- |
| **Session Identity** | Session title, target repository, immutable status, and selected session selector |
| **Scan Summary** | Completed scans, distinct findings discovered, and open findings at the latest scan |
| **Severity Distribution** | Recorded counts for Critical / Blocker, High, Medium / Major, and Low / Minor / Info (omitted when incomplete—never guessed) |
| **Session Timing** | Explicitly separates **elapsed monitoring window** (first-to-last event) from **measured active work** (gaps are not counted as work) |
| **Candidate Outcomes** | Repair attempts, verified candidates, rejected candidates, and unverified/blocked candidates—always labeled *"candidate gates are not merged fixes"* |
| **Code-Quality Comparison** | First-to-latest open-finding delta across comparable revisions only |
| **Failures & Recovery** | Persisted failure events, transient retries, recovered queue claims, and Omega checkpoint resumes |
| **Candidate Evidence** | Linked finding, session, candidate head SHA, analysis/check ID, and safe `https://github.com/` Draft PR links |
| **Next Actions & Timeline** | Actionable human review steps plus expandable UTC event timeline and open findings list |

### Unified Export Control

Instead of scattered links, the report header provides a single **Download Report** dropdown backed by the existing authenticated endpoints:

- **PDF** — print-styled PDF export via the browser's print-to-PDF flow (hides sidebar, controls, and roast banner automatically).
- **Markdown (`.md`)** — escaped, version-control-ready brief from `/api/report/:sessionId/markdown`.
- **HTML (`.html`)** — self-contained, CSP-locked HTML report from `/api/report/:sessionId/html`.

All exports reflect the currently selected session.

---

## 3. Agent Responsibilities

Nirikshan separates inspection, editing, verification, and reporting across four bounded roles orchestrated by **Future AGI Omega**:

```mermaid
flowchart LR
    S["Scout<br/>Read-only discovery"] --> R["Repair<br/>Single-line Tirion candidate"]
    R --> G["Guardian<br/>Isolated diff, tests & gate"]
    G --> A["Analyst<br/>Evidence-based Morning Report"]
```

| Role | Responsibility | Evidence & Safety Boundary |
| --- | --- | --- |
| **Scout** | Gathers repository context and SonarQube Cloud findings | Strips untrusted issue prose, verifies repository ID and branch, classifies sensitive findings for human review instead of auto-repair |
| **Repair** | Delegates eligible, narrowly scoped fixes to **Tirion** | Requests one bounded JSON line via Omega Core into a private bare Git store; no fallback edits or unapproved host writes |
| **Guardian** | Validates every candidate before any draft PR is created | Checks parent commit, `numstat`, allowed source path, file modes, pinned test hashes, isolated test results, and exact-revision SonarQube checks |
| **Analyst** | Synthesizes persisted handoffs, events, and reviews into the Morning Report | Never promotes a candidate to a merged fix; re-checks draft PR heads and blocks earlier approvals if access is lost or the head changes |

---

## 4. Amma's Morning Roast — Four Languages

From any loaded Morning Report, operators can open **Amma's Morning Roast** — an optional, theatrical modal styled in Nirikshan's own **sage-green and forest-green palette** (`#EEF2E8` surface, `#DCE7D8` cards, `#16382B` primary actions, `#E66249` dramatic roast accent) over a darkened blurred backdrop.

Rather than generic internet slang or static jokes, the engine captures the familiar warmth, sarcasm, dramatic disappointment, and domestic comparisons of an Indian mother inspecting her child's messy repository in the morning—roasting the **code and habits**, never the developer's identity or personal dignity.

### Four Independently Authored Native Languages

| Language | Script & Locale | Example Tone Reference |
| --- | --- | --- |
| **English** | `en-IN` / `en-US` | *"Seven problems in one repository? When I ask you to clean your room, at least you hide the mess properly."* |
| **Kannada** | ಕನ್ನಡ (`kn-IN`) | *"ಏನೋ ಇದು? ಇಷ್ಟು ಹೊತ್ತು ಕೂತು ಇದೇನಾ ಮಾಡಿದ್ದು? ಮೊದಲು ಈ ಕೋಡ್ ಸರಿಮಾಡು, ಆಮೇಲೆ ದೊಡ್ಡ ಡೆವಲಪರ್ ಅಂತ ಹೇಳ್ಕೋ!"* |
| **Hindi** | हिन्दी (`hi-IN`) | *"इतनी देर कंप्यूटर के सामने बैठकर यही किया है? पहले ये गड़बड़ ठीक करो, फिर मुझे अपनी कोडिंग की तारीफ़ सुनाना!"* |
| **Telugu** | తెలుగు (`te-IN`) | *"ఏంట్రా ఇది? ఇంతసేపు కంప్యూటర్ ముందు కూర్చుని చేసింది ఇదేనా? ముందు ఈ కోడ్ సరిగ్గా చెయ్యి, తర్వాత గొప్పలు చెప్పు!"* |

Switching language updates the **headline, roast dialogue, verdict label, severity labels, agent commentary, UI controls, copy summary, and voice locale** simultaneously.

### Zero External Runtime APIs

The roast engine (`src/roastModel.ts`) runs **100% locally and offline** with no external LLM, translation, or paid voice APIs:

- **Report-aware conditional logic** with tailored dialogue pools for:
  - Clean repositories *(proud appreciation and light teasing—no invented criticism)*
  - Low, Medium, High, and Critical findings
  - Multiple unresolved findings
  - Successful and failed candidate validation
  - Network interruptions and transient retries
  - Blocked sessions
  - Zero repair attempts with no eligible findings *(treated as restraint, not failure)*
  - Missing or incomplete evidence
- **Composable variation + deduplication**: the **Roast Again** button tracks recent variant IDs so repeated clicks deliver fresh combinations without immediate repetition.
- **Local-only speech synthesis (`src/roastVoice.ts`)**:
  - Handles empty initial `speechSynthesis.getVoices()` via the `voiceschanged` event.
  - Strictly enforces `localService: true` voices—**never sends roast text to an online TTS service**.
  - Matches `en-IN` / `en-US`, `kn-IN`, `hi-IN`, and `te-IN` and prefers suitable female voices where installed (e.g., macOS `Soumya`, `Geeta`, `Lekha`).
  - Splits dialogue by sentence for natural pacing, shows playback progress and a **Stop voice** control, and cancels cleanly on language switch or close.
  - Explains clearly when a device lacks a local voice for a chosen language instead of faking playback.
- **Controls**: Language selector · Hear Amma · Stop voice · Roast Again · Sound on/off toggle (click-only, never auto-plays) · Copy roast · Back to Professional Report · Close (`Escape` supported, focus restored, `prefers-reduced-motion` respected).

---

## 5. Entertainment Score (0–100)

The animated **Roast Score** is a playful presentation metric designed solely for Morning Roast storytelling. **It is not a SonarQube rating, security grade, or merge gate.**

### Formula

```text
score = min(100, (critical × 40) + (high × 20) + (medium × 10) + (low × 3))
```

Normalized severity mapping:
- `BLOCKER`, `CRITICAL` → **critical** (`× 40`)
- `HIGH` → **high** (`× 20`)
- `MAJOR`, `MEDIUM` → **medium** (`× 10`)
- `MINOR`, `LOW`, `INFO` → **low** (`× 3`)

If the session has **no completed scan**, missing open count, mismatched severity array length, or any unknown severity label, the score is withheld as **Unavailable (`—`)**. Missing data is never penalized or invented.

### Escalating Verdicts

| Score | English Verdict | Kannada (ಕನ್ನಡ) | Hindi (हिन्दी) | Telugu (తెలుగు) |
| :---: | --- | --- | --- | --- |
| **0–10** | Amma Is Proud | ಅಮ್ಮ ಖುಷಿಯಾಗಿದ್ದಾಳೆ | अम्मा ख़ुश है | అమ్మ గర్వపడుతోంది |
| **11–30** | Small Scolding | ಸಣ್ಣ ಗದರಿಕೆ | हल्की डाँट | చిన్న మందలింపు |
| **31–50** | Kitchen Lecture | ಅಡುಗೆಮನೆ ಪಾಠ | रसोई वाली क्लास | వంటగది పాఠం |
| **51–75** | Full Morning Scolding | ಬೆಳಗಿನ ಪೂರ್ಣ ಗದರಿಕೆ | सुबह की पूरी डाँट | ఉదయం పూర్తి తిట్లు |
| **76–90** | Family-Level Disappointment | ಮನೆಮಂದಿ ಮುಂದೆ ಮುಜುಗರ | पूरे परिवार के सामने शर्मिंदगी | కుటుంబం ముందు పరువు పోయింది |
| **91–100** | Emergency Amma Intervention | ತುರ್ತು ಅಮ್ಮನ ಹಸ್ತಕ್ಷೇಪ | अम्मा का आपात हस्तक्षेप | అమ్మ అత్యవసర జోక్యం |

An info button (`i`) inside the scorecard toggles the exact formula explanation on demand.

---

## 6. First Maintenance Run — Honest Account (Interrupted)

> [!NOTE]
> The metrics below come from the **first recorded maintenance run**, which stopped before reaching a full six-hour uninterrupted window. They are reported transparently as observed.

| Metric | Recorded Value | Notes |
| --- | --- | --- |
| **Successful Scans** | **31** | Completed scheduled scans recorded |
| **Observed Duration** | **5h 13m 29s** | Elapsed window from start to interruption (not continuous active work) |
| **Open Findings** | **0** | Clean target baseline during these scans |
| **Repair Attempts** | **0** | No eligible findings required autonomous repair |
| **Execution Failures** | **1** | Recorded after retries were exhausted; run ended interrupted |
| **Measured Active Work** | **201.38 s** | Actual measured execution time across attempts (gaps excluded) |

### What This Demonstrates Honestly

- **Elapsed time ≠ active work time**: Nirikshan distinguishes the **5h 13m 29s** monitoring window from the **201.38 seconds** of measured work—no idle gap is disguised as compute activity.
- **Zero repairs ≠ failure**: With **0 open findings**, zero repair attempts reflects the policy boundary (no unnecessary or fabricated edits).
- **One failure after retries** is reported directly rather than hidden behind a green summary.

---

## 7. Final Six-Hour Maintenance Evidence (Pending)

> [!IMPORTANT]
> **Status: Pending active run completion.** A separate six-hour autonomous maintenance session is currently running outside this documentation checkout. No final numbers, repair counts, PR checks, or runtime totals from that active run have been recorded here yet.

When the active session finishes and its sanitized artifacts are reviewed, populate this table strictly from the generated `manifest.json`, `events.jsonl`, `report.md`, and `report.html`:

| Metric | Final 6-Hour Value | Evidence Source |
| --- | --- | --- |
| **Session UUID** | `PENDING` | `runs/<session-uuid>/manifest.json` |
| **Target Repository & Base SHA** | `PENDING` | `runs/<session-uuid>/manifest.json` |
| **Completed Scans** | `PENDING` | `runs/<session-uuid>/report.md` |
| **Elapsed Window** | `PENDING` | `runs/<session-uuid>/events.jsonl` |
| **Measured Active Work** | `PENDING` | `runs/<session-uuid>/report.md` |
| **Distinct / Open Findings** | `PENDING` | `runs/<session-uuid>/report.md` |
| **Repair Attempts / Verified Candidates** | `PENDING` | `runs/<session-uuid>/report.md` |
| **Failures & Recovery Events** | `PENDING` | `runs/<session-uuid>/events.jsonl` |
| **Draft PR(s) & Exact-Head Checks** | `PENDING` | GitHub / SonarQube Cloud URLs |

---

## 8. Screenshots & Visual Showcase

> [!CAUTION]
> **Labeling policy:** The screenshots below are **synthetic UI previews** demonstrating the Professional Morning Report and four-language Morning Roast interface. They are **not** final evidence from the active six-hour maintenance run.

### Professional Morning Report

![Nirikshan Professional Morning Report — synthetic UI preview](./docs/morning-report/professional.png)

*Synthetic UI preview — Professional Morning Report view and unified Download Report controls.*

### Amma's Morning Roast — Four Languages

#### English
![Amma's Morning Roast in English — synthetic UI preview](./docs/morning-report/roast-english.png)

*Synthetic UI preview — English (`en-IN` / `en-US`) Morning Roast.*

#### Kannada (ಕನ್ನಡ)
![Amma's Morning Roast in Kannada — synthetic UI preview](./docs/morning-report/roast-kannada.png)

*Synthetic UI preview — Kannada (`kn-IN`) Morning Roast.*

#### Hindi (हिन्दी)
![Amma's Morning Roast in Hindi — synthetic UI preview](./docs/morning-report/roast-hindi.png)

*Synthetic UI preview — Hindi (`hi-IN`) Morning Roast.*

#### Telugu (తెలుగు)
![Amma's Morning Roast in Telugu — synthetic UI preview](./docs/morning-report/roast-telugu.png)

*Synthetic UI preview — Telugu (`te-IN`) Morning Roast.*

---

## 9. Tirion, Omega & SonarQube Integration

| Integration | Role in Nirikshan | Verification Surface |
| --- | --- | --- |
| **Future AGI Omega** | Durable scheduling (10-minute due epochs inside a 390-minute window), native workflow steps, checkpoint recovery, and provenance memory | [`server/omega/scheduler.ts`](./server/omega/scheduler.ts), [`server/omega/workflow.ts`](./server/omega/workflow.ts), [`docs/recovery.md`](./docs/recovery.md) |
| **Tirion** | Executes narrowly scoped candidate proposals over stdin via Omega Core; never bypasses Guardian validation or edits the host directly | [`server/adapters/repair.ts`](./server/adapters/repair.ts), [`docs/proofs.md`](./docs/proofs.md) |
| **SonarQube Cloud** | Provides read-only issue discovery and exact-revision quality-gate checks against the separate maintenance lab (`pavannaveen60-collab_nirikshan-maintenance-lab`) | [`server/integrations.ts`](./server/integrations.ts), [`server/domain/maintenance.ts`](./server/domain/maintenance.ts) |
| **GitHub** | Read-only repository discovery for the dashboard; restricted draft-PR publishing only under explicit authorization with immutable repository ID checks | [`server/adapters/github.ts`](./server/adapters/github.ts), [`server/adapters/lab.ts`](./server/adapters/lab.ts) |

---

## 10. Supporting Evidence & Documentation

### Repository Docs (Available Now)
- [README.md](./README.md) — setup, environment boundaries, and Morning Report modes
- [docs/architecture.md](./docs/architecture.md) — finding-to-decision flow and role boundaries
- [docs/security.md](./docs/security.md) — authentication, isolation, and credential separation
- [docs/recovery.md](./docs/recovery.md) — crash recovery and durable checkpoint design
- [docs/proofs.md](./docs/proofs.md) — Tirion transport proof and offline recovery harness notes
- [docs/overnight-run.md](./docs/overnight-run.md) — authorization contract and runbook
- [docs/judging-evidence.md](./docs/judging-evidence.md) — judging checklist and release gates

### Core Morning Report & Roast Source
- [server/reports/brief.ts](./server/reports/brief.ts) — evidence aggregation and timing calculation
- [server/reports/render.ts](./server/reports/render.ts) — escaped Markdown and CSP-locked HTML exports
- [src/roastModel.ts](./src/roastModel.ts) — four-language dynamic roast engine & score formula
- [src/roastVoice.ts](./src/roastVoice.ts) — strictly local Web Speech API voice engine
- [src/MorningRoast.tsx](./src/MorningRoast.tsx) & [src/MorningRoast.css](./src/MorningRoast.css) — sage-green Morning Roast modal

### Final Run Artifacts (To Be Linked After Active Run Completes)
- `PENDING` — Sanitized final `manifest.json` excerpt
- `PENDING` — Sanitized final `report.md` / `report.html`
- `PENDING` — Sanitized final `events.jsonl` summary
- `PENDING` — Draft PR URL(s) and exact-revision SonarQube Cloud check links (if eligible findings occur)
- `PENDING` — Demo video link (under 3 minutes)

---

<div align="center">

### Safety & Evidence Integrity

**Nirikshan never auto-merges pull requests, never fabricates findings or passing gates, and never sends Morning Roast text to external APIs.**

*Built for the WeMakeDevs Night Shift Hackathon.*

</div>
