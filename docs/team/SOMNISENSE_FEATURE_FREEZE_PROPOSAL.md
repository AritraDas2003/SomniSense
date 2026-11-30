# SOMNISENSE — Feature Freeze Proposal (Pre-Phase 4.7 Submission Gate)

**Proposed Freeze Target:** `SOMNISENSE-MCA-RC1` Baseline (`stage4/continuous-monitoring-simulator`)  
**Status:** **PROPOSAL ONLY — NOT YET ACTIVE** *(requires completion of teammate onboarding + feedback triage + Project Owner and 5-member team sign-off)*

---

## 1. Objective & Activation Prerequisites

**Do not treat the application as frozen until every prerequisite below is completed and evidenced:**

1. **Five-Member Independent Onboarding:** All five confirmed members (`Debjit Ghosh`, `Aritra Das`, `Anurag Roy`, `Diya Laha`, `Koninika Biswas`) launch the five-service Docker stack independently (`1/5` complete: Debjit Workstation 1 verified; 4 teammates pending).
2. **Practical Exercises 1–10:** Each member completes Exercises 1–10 in [`TEAM_SYSTEM_PRACTICAL_EXERCISES.md`](TEAM_SYSTEM_PRACTICAL_EXERCISES.md) (`Debjit` Workstation 1 QA complete; teammates pending).
3. **Genuine Feedback Collection:** Onboarding observations and UI/ops notes recorded in [`TEAM_FEEDBACK_AND_DEFECT_REGISTER.md`](TEAM_FEEDBACK_AND_DEFECT_REGISTER.md) (pending teammate execution).
4. **Defect Triage:** All High/Critical defects and open operational items (including manual admin password rotation `P45-SEC-01`) triaged and closed or dispositioned.
5. **Full Team Demonstration Rehearsal:** Timed five-member rehearsal completed end-to-end against [`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md) (pending).
6. **Five-Member Approval:** Explicit `YES` sign-off recorded from all five team members in Section 4 below before Phase 4.7 academic documentation lock-in.

---

## 2. Recommended Frozen Application Baseline (Allowed Only After Sign-Off)

Upon team approval, the following components freeze — meaning **only Critical/High bug fixes or pure documentation edits** are permitted:

1. **Container Topology:** Five Docker Compose services (`frontend` + Nginx, `backend`, `postgres` 19, `ai-service`, `simulator-worker`) binding strictly `127.0.0.1:8088` on host.
2. **Frontend Application:** Existing React 19 UI routes (`/login`, `/dashboard`, `/patients`, `/patients/new`, `/patients/:patientId`, `/devices`), 4 monitoring tabs, Recharts visualisations, `2s` incremental REST polling, SQE metadata & uncalibrated score disclosures, light/dark themes.
3. **Backend APIs & Persistence:** Existing Spring Boot 4.2.0 REST contracts, `HttpOnly` + `X-XSRF-TOKEN` security, `ADMIN` & `OPERATOR` RBAC, `SlidingWindowScheduler`, `InferenceJobService`, and `SimulationLifecycleService`.
4. **PostgreSQL Schema:** Flyway migrations `V1`–`V8` (`ddl-auto=validate`, `clean-disabled=true`).
5. **AI Model:** Frozen Model C `phase7_model_c:1.0.0` (`16` features, `threshold=0.50`, unchanged 5 SHA-256 digests).
6. **Sensor Quality Engine:** Active `phase3b_sqe:1.0.1` and legacy `phase3b_sqe:1.0.0` parity rules.
7. **Simulator Scenarios:** `normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`.

---

## 3. Explicitly Excluded Future Work (Out of Scope for Current MCA Submission)

The following items remain deferred to future work unless explicitly authorized by an emergency change decision:

- WebSockets or Server-Sent Events (SSE) transport rewrite.
- Physical Bluetooth Low Energy (`BLE`) / Wi-Fi oximeter hardware drivers.
- MESA Sleep confirmatory external validation (blocked on data-access grant).
- Model C retraining, recalibration, or feature-contract alteration.
- Clinical diagnosis claims or regulatory validation workflows.
- Multi-node HA cloud deployment or external TLS certificate automation.
- New UI pages (e.g., full web-based staff user administration or persistent clinician review sign-off tables requiring `V9+` migrations).

---

## 4. Freeze Sign-Off Gate (All Entries Currently `PENDING`)

| Approval Role | Member Name | Onboarding & Rehearsal Complete (`Y/N`) | Feedback Triaged (`Y/N`) | Approved (`PENDING`/`YES`) | Date |
|---|---|---|---|---|---|
| Project Lead, AI/ML & API Integration | Debjit Ghosh | *Workstation 1 verified; 5-member Demo Rehearsal Pending* | *Open (`P45-SEC-01`)* | **PENDING** | — |
| Backend Developer | Aritra Das | *Pending independent verification & rehearsal* | *PENDING* | **PENDING** | — |
| Database Developer | Anurag Roy | *Pending independent verification & rehearsal* | *PENDING* | **PENDING** | — |
| Frontend Developer | Diya Laha | *Pending independent verification & rehearsal* | *PENDING* | **PENDING** | — |
| Frontend Developer | Koninika Biswas | *Pending independent verification & rehearsal* | *PENDING* | **PENDING** | — |
