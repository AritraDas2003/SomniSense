# SOMNISENSE — Team Feedback & Defect Triage Register

**Baseline Candidate:** `SOMNISENSE-MCA-RC1`  
**Status:** **OPEN FOR TEAM ONBOARDING FEEDBACK (`PENDING` TEAM TRIALS)**  

> [!IMPORTANT]
> **Strict Non-Fabrication Policy:** Every entry below remains **PENDING** until actual team members independently clone, install, complete [Exercises 1–10](TEAM_SYSTEM_PRACTICAL_EXERCISES.md), and rehearse the demonstration. Do not invent synthetic feedback entries.

---

## 1. Categories & Severity Classification

### Covered Categories
1. Application functionality
2. UI / UX
3. Performance
4. Simulator
5. AI output
6. Sensor-quality information (`SQE`)
7. Documentation
8. Installation & onboarding
9. Security & credentials
10. Demonstration experience

### Severity Levels
- **Critical:** Blocks startup, corrupts DB data, breaks auth/CSRF/RBAC, or produces false security exposure (`Fix Mandatory Before Demo`).
- **High:** Core workflow fails reliably without clear workaround (`Fix Mandatory Before Feature Freeze`).
- **Medium:** Non-blocking bug or UX confusion requiring documented workaround (`Triage & Decide Before Phase 4.7`).
- **Low:** Minor layout polish, typo, or informational adjustment.
- **Enhancement Request:** New capability candidate (normally deferred past [`SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md`](SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md) unless panel-critical).

---

## 2. Independent Teammate Onboarding Feedback Tracker (`PENDING`)

| Member Seat / Name | Workstation OS & Docker Version | Install & Startup Experience (`PASS`/`ISSUE`) | Exercises 1–10 Status | Feedback Summary | Logged Date |
|---|---|---|---|---|---|
| Member 2 (Aritra Das) | *Pending* | *PENDING* | *PENDING* | *Awaiting independent setup run* | — |
| Member 3 (Diya019) | *Pending* | *PENDING* | *PENDING* | *Awaiting independent setup run* | — |
| Member 4 (*TBD*) | *Pending* | *PENDING* | *PENDING* | *Awaiting independent setup run* | — |
| Member 5 (*TBD*) | *Pending* | *PENDING* | *PENDING* | *Awaiting independent setup run* | — |

---

## 3. Pre-Populated Phase 4.5 Technical Observations (Carried Into Triage)

*(Recorded directly from verified Phase 4.5 execution — NOT teammate feedback:)*

| Issue ID | Category | Severity | Description & Steps / Evidence | Owner | Status |
|---|---|---|---|---|---|
| **P45-SEC-01** | Security & Credentials | **High (Operational Action)** | Initial workstation bootstrap admin password previously appeared in a shared execution log; `audit_logs` confirms `0` password rotations to date ([`SECURITY_AND_API_CONTRACT_REPORT.md`](../qa/phase4_5/SOMNISENSE_PHASE_4_5_SECURITY_AND_API_CONTRACT_REPORT.md)). Action: Project owner rotates manually via `POST /api/v1/auth/password`. | Project Lead (Debjit Ghosh) | **OPEN (Human Action)** |
| **P45-PERF-01** | Performance / Onboarding | **Medium** | `compose.yaml` binds `127.0.0.1:8088`, causing Windows `localhost` probes resolving `[::1]` to pay `~2,000 ms` IPv6 fallback timeout (`127.0.0.1:8088` replies in `2.75–50.07 ms`). Mitigated in docs by recommending `http://127.0.0.1:8088`. | DevOps / Docs | **MITIGATED IN DOCS** |
| **P45-UX-01** | UI / UX | **Low** | On `Mobile 390×844`, the 4th monitoring tab (`Session & Device`) ends at `right=393px` inside its horizontally scrollable tab bar while page `scrollWidth === 390px` (`06_patient_overview_mobile.png`). | Frontend Track | **ACCEPTED (Non-Blocking)** |

---

## 4. Defect & Feedback Capture Template (Use for All New Team Findings)

Copy a row/section below whenever a team member reports an issue during Phase 4.6 onboarding or demo rehearsal:

```markdown
### Issue ID: `FB-XXX`
- **Reporter / Workstation OS:** `<Name / Windows-WSL2 | macOS | Linux>`
- **Category:** `<Functionality | UI/UX | Performance | Simulator | AI Output | SQE | Docs | Install | Security | Demo>`
- **Severity:** `<Critical | High | Medium | Low | Enhancement>`
- **Affected Component:** `<frontend | backend | ai-service | simulator-worker | postgres | docker | docs>`
- **Description:** `<Clear 1-2 sentence problem summary>`
- **Reproduction Steps:** `1. ... 2. ... 3. ...`
- **Expected Behaviour:** `<What should happen>`
- **Actual Behaviour:** `<What actually happened>`
- **Evidence (Sanitized — NO `.env.docker` or passwords):** `<Screenshot filename or trimmed container log snippet>`
- **Assigned Owner:** `<TBD>`
- **Status:** `<OPEN | IN_TRIAGE | FIXED | DEFERRED_POST_FREEZE | WON'T_FIX>`
```
