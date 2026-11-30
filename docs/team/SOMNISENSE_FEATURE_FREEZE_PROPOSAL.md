# SOMNISENSE — Feature Freeze Proposal (Pre-Phase 4.7 Submission Gate)

**Proposed Freeze Target:** `SOMNISENSE-MCA-RC1` Baseline (`stage4/continuous-monitoring-simulator`)  
**Status:** **PROPOSAL ONLY — NOT YET ACTIVE** *(requires completion of teammate onboarding + feedback triage + Project Owner and 5-member team sign-off)*

---

## 1. Objective

Once all five team members complete independent environment setup, finish system exercises, log onboarding feedback, and finish rehearsal, locking application architecture and features protects reliability ahead of Phase 4.7 final academic thesis/documentation preparation.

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
| Project Lead & AI/ML | Debjit Ghosh | *Workstation QA done; Demo Rehearsal Pending* | *Open (`P45-SEC-01`)* | **PENDING** | — |
| Member 2 | Aritra Das | *PENDING* | *PENDING* | **PENDING** | — |
| Member 3 | Diya019 | *PENDING* | *PENDING* | **PENDING** | — |
| Member 4 | *[Confirmed Name TBD]* | *PENDING* | *PENDING* | **PENDING** | — |
| Member 5 | *[Confirmed Name TBD]* | *PENDING* | *PENDING* | **PENDING** | — |
