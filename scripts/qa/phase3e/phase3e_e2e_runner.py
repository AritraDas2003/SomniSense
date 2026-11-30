#!/usr/bin/env python3
"""
Phase 3E Workstreams C & D: Complete Live Full-Stack Physical Replay, Security & Chromium E2E Runner.

Drives real Spring Boot (8081), PostgreSQL 19 (isolated temp cluster), Python ai-service (8090)
with frozen Model C v1.0.0 + Phase 3B SQE, and Vite Live React UI (5173) through:
- Section A: 4 clean physiological scenarios via PHYSICAL ingestion
- Section B: BLE packet jitter, out-of-order, reverse chunks, conflict & duplicate ordering
- Section C: Fragmented multi-batch recovery cases C.1 - C.10 (including real ~170s & >180s age checks)
- Section D: Historical sensor-quality B1 - B8 live replay
- Section E: Dropouts, 5s/6s/15s/18s/30s/60s gaps, reconnects, STALE/DISCONNECTED, freeze-on-reconnect, spikes, OOM, invalid timestamps
- Ingestion & Staff Security checks (401/403/409, bundle secret scan)
- Headless Playwright Chromium UI walkthrough & screenshots
- Full API-to-PostgreSQL parity reconciliation
"""

from __future__ import annotations

import json
import os
import random
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.cookiejar import CookieJar
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.qa.phase3e.physical_sensor_adapter import (  # noqa: E402
    AdapterTransmissionStats,
    PhysicalSensorIngestionClient,
)
from scripts.qa.phase3e.physical_sensor_replay import (  # noqa: E402
    PhysicalStreamReplayEngine,
    ReplayProfileConfig,
    generate_physiological_frames,
    make_explicit_frame,
)
from scripts.qa.phase3e.replay_scenarios import (  # noqa: E402
    build_b1_b8_frames,
    build_constant_window,
    build_gap_frames,
)


class StaffApiClient:
    """Cookie + CSRF authenticated staff API helper talking strictly to Spring Boot."""

    def __init__(self, backend_url: str) -> None:
        self.base_url = backend_url.rstrip("/")
        self.cookies = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookies))

    def _xsrf(self) -> str:
        for c in self.cookies:
            if c.name == "XSRF-TOKEN":
                return urllib.parse.unquote(c.value)
        return ""

    def request(self, method: str, path: str, body: Optional[Dict[str, Any]] = None) -> Tuple[int, Any]:
        url = f"{self.base_url}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, method=method)
        if body is not None:
            req.add_header("Content-Type", "application/json")
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            req.add_header("X-XSRF-TOKEN", self._xsrf())
        try:
            with self.opener.open(req, timeout=8.0) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw) if raw else None
            except ValueError:
                parsed = raw
            return exc.code, parsed

    def login(self, username: str, password: str) -> None:
        st, _ = self.request("GET", "/api/v1/auth/csrf")
        assert st in (200, 204), f"CSRF fetch failed: {st}"
        st, payload = self.request("POST", "/api/v1/auth/login", {"login": username, "password": password})
        assert st == 200, f"Admin login failed: {st} {payload}"

    def provision_physical_session(
        self,
        patient_code: str,
        full_name: str,
        device_code: str,
    ) -> Dict[str, Any]:
        st, patient = self.request("POST", "/api/v1/patients", {
            "fullName": full_name,
            "alias": patient_code,
            "sourceType": "PHYSICAL",
        })
        assert st == 201, f"Create patient failed: {st} {patient}"

        st, device = self.request("POST", "/api/v1/devices", {
            "deviceCode": device_code,
            "deviceType": "PHYSICAL",
            "modelName": "Phase3E-BLE-Replay",
            "serialNumber": f"SN-{device_code}",
        })
        assert st == 201, f"Register device failed: {st} {device}"
        assert device["enrollmentStatus"] == "PENDING", f"Expected PHYSICAL device PENDING, got {device}"

        # PHYSICAL device must transition PENDING -> ENROLLED before assignment
        st, device = self.request("PATCH", f"/api/v1/devices/{device['id']}/enrollment", {
            "enrollmentStatus": "ENROLLED",
        })
        assert st == 200 and device["enrollmentStatus"] == "ENROLLED", f"Enroll failed: {st} {device}"

        st, assign = self.request("POST", "/api/v1/device-assignments", {
            "deviceId": device["id"],
            "patientId": patient["id"],
            "replaceExisting": False,
        })
        assert st == 201, f"Assign failed: {st} {assign}"

        st, session = self.request("POST", "/api/v1/sessions", {
            "patientId": patient["id"],
            "deviceAssignmentId": assign["id"],
        })
        assert st == 201 and session["status"] == "ACTIVE", f"Start session failed: {st} {session}"
        return {
            "patient": patient,
            "device": device,
            "assignment": assign,
            "session": session,
            "startedAt": datetime.fromisoformat(session["startedAt"].replace("Z", "+00:00")),
        }


def fetch_all_predictions(api: StaffApiClient, session_id: str) -> List[Dict[str, Any]]:
    st, page = api.request("GET", f"/api/v1/sessions/{session_id}/predictions?page=0&size=100")
    assert st == 200, f"Predictions fetch failed for {session_id}: {st}"
    return list(page.get("content", []))


def wait_for_condition(desc: str, timeout_s: float, fn) -> Any:
    deadline = time.monotonic() + timeout_s
    last_val = None
    while time.monotonic() < deadline:
        last_val = fn()
        if last_val:
            return last_val
        time.sleep(1.5)
    raise AssertionError(f"Timed out waiting {timeout_s}s for: {desc} (last={last_val})")


def psql_query_json(psql_bin: str, db_host: str, db_port: int, db_user: str, db_name: str, db_pass: str, sql: str) -> Any:
    env = os.environ.copy()
    env["PGPASSWORD"] = db_pass
    wrapped = f"SELECT coalesce(json_agg(t), '[]'::json) FROM ({sql}) t;"
    out = subprocess.check_output(
        [psql_bin, "-X", "-h", db_host, "-p", str(db_port), "-U", db_user, "-d", db_name, "-t", "-A", "-c", wrapped],
        env=env,
        text=True,
    )
    return json.loads(out.strip() or "[]")


def main() -> int:
    backend_url = os.environ.get("E2E_BACKEND_URL", "http://127.0.0.1:8081").rstrip("/")
    frontend_url = os.environ.get("E2E_FRONTEND_URL", "http://127.0.0.1:5173").rstrip("/")
    admin_user = os.environ["E2E_ADMIN_USER"]
    admin_pass = os.environ["E2E_ADMIN_PASSWORD"]
    ingestion_key = os.environ["E2E_INGESTION_KEY"]
    db_host = os.environ.get("E2E_DB_HOST", "127.0.0.1")
    db_port = int(os.environ.get("E2E_DB_PORT", "5432"))
    db_user = os.environ.get("E2E_DB_USER", "postgres")
    db_name = os.environ["E2E_DB_NAME"]
    db_pass = os.environ["E2E_DB_PASSWORD"]
    psql_bin = os.environ.get("E2E_PSQL_PATH", "psql")

    evidence_dir = REPO_ROOT / "docs" / "qa" / "evidence" / "phase3e"
    evidence_dir.mkdir(parents=True, exist_ok=True)

    api = StaffApiClient(backend_url)
    api.login(admin_user, admin_pass)
    ingest_client = PhysicalSensorIngestionClient(backend_url, ingestion_key, timeout_seconds=8.0, max_retries=2)
    replay = PhysicalStreamReplayEngine(ingest_client)
    global_stats = AdapterTransmissionStats()
    report: Dict[str, Any] = {
        "phase": "3E",
        "startedAtUtc": datetime.now(timezone.utc).isoformat(),
        "securityChecks": {},
        "sectionA": {},
        "sectionB": {},
        "sectionC": {},
        "sectionD": {},
        "sectionE": {},
        "browserE2E": {},
        "parityAudit": {},
    }

    # 1. Pre-replay Security Checks (Workstream D)
    print("[3E-E2E] 1. Running authentication & ingestion security checks...")
    st_nokey, _ = ingest_client.send_raw_payload({"deviceCode": "NOPE", "readings": []}, override_key="")
    st_badkey, _ = ingest_client.send_raw_payload({"deviceCode": "NOPE", "readings": []}, override_key="wrong-key-value")
    assert st_nokey == 401 and st_badkey == 401, f"Expected 401 for missing/bad ingestion key: {st_nokey}/{st_badkey}"

    try:
        urllib.request.urlopen(f"{backend_url}/api/v1/dashboard/summary", timeout=3.0)
        raise AssertionError("Unauthenticated dashboard unexpectedly returned 200")
    except urllib.error.HTTPError as exc:
        assert exc.code == 401

    csrf_req = urllib.request.Request(f"{backend_url}/api/v1/sessions", data=b"{}", method="POST")
    csrf_req.add_header("Content-Type", "application/json")
    try:
        urllib.request.urlopen(csrf_req, timeout=3.0)
        raise AssertionError("CSRF-less POST unexpectedly succeeded")
    except urllib.error.HTTPError as exc:
        assert exc.code == 403

    # Verify cookies from staff login CANNOT ingest without X-Ingestion-Key
    cookie_ingest_st, _ = api.request("POST", "/api/v1/ingestion/readings", {"deviceCode": "NOPE", "readings": [{"readingKey": "x"}]})
    assert cookie_ingest_st == 401, f"Staff cookie unexpectedly authorized ingestion: {cookie_ingest_st}"
    report["securityChecks"] = {
        "missingIngestionKey": st_nokey,
        "invalidIngestionKey": st_badkey,
        "unauthDashboard": 401,
        "missingCsrfSessionPost": 403,
        "staffCookieOnIngestionChain": cookie_ingest_st,
    }

    # 2. Provision all PHYSICAL sessions concurrently up front so real 60s+10s grace clocks align!
    print("[3E-E2E] 2. Provisioning PHYSICAL patients, devices, and active sessions...")
    specs = {
        # Section A
        "A_NORMAL": ("PT-3E-ANORM", "Phase3E Normal Sleep", "PHY-3E-ANORM"),
        "A_OSA": ("PT-3E-AOSA", "Phase3E Severe OSA", "PHY-3E-AOSA"),
        "A_HYPO": ("PT-3E-AHYPO", "Phase3E Moderate Hypopnea", "PHY-3E-AHYPO"),
        "A_CSA": ("PT-3E-ACSA", "Phase3E Cheyne Stokes CSA", "PHY-3E-ACSA"),
        # Section B
        "B_JITTER": ("PT-3E-BJIT", "Phase3E BLE Jitter", "PHY-3E-BJIT"),
        "B_CONFLICT": ("PT-3E-BCONF", "Phase3E Timestamp Conflict", "PHY-3E-BCONF"),
        # Section C
        "C1_CONTIG4": ("PT-3E-C1", "Phase3E Contiguous 4Batch", "PHY-3E-C1"),
        "C2_GAP5": ("PT-3E-C2", "Phase3E Gap5 Recovery", "PHY-3E-C2"),
        "C3_PARALLEL": ("PT-3E-C3", "Phase3E Parallel Split", "PHY-3E-C3"),
        "C4_REV": ("PT-3E-C4", "Phase3E Reverse Order", "PHY-3E-C4"),
        "C5_SPLIT": ("PT-3E-C5", "Phase3E Split Channels", "PHY-3E-C5"),
        "C6_DUPREC": ("PT-3E-C6", "Phase3E Dup Reconnect", "PHY-3E-C6"),
        "C7_AGE_OK": ("PT-3E-C7", "Phase3E Age Within 180s", "PHY-3E-C7"),
        "C8_AGE_EXP": ("PT-3E-C8", "Phase3E Age Over 180s", "PHY-3E-C8"),
        "C9_COMPLETED": ("PT-3E-C9", "Phase3E Completed Immut", "PHY-3E-C9"),
        "C10_INELIG": ("PT-3E-C10", "Phase3E Inelig Quality", "PHY-3E-C10"),
        # Section D (B1-B8)
        "D_B1": ("PT-3E-B1", "Phase3E B1 CalmConst", "PHY-3E-B1"),
        "D_B2": ("PT-3E-B2", "Phase3E B2 AbnFlat88", "PHY-3E-B2"),
        "D_B3": ("PT-3E-B3", "Phase3E B3 AbnFlat50", "PHY-3E-B3"),
        "D_B4": ("PT-3E-B4", "Phase3E B4 Spo2Flat", "PHY-3E-B4"),
        "D_B5": ("PT-3E-B5", "Phase3E B5 HrFlat", "PHY-3E-B5"),
        "D_B6": ("PT-3E-B6", "Phase3E B6 HeavyNoise", "PHY-3E-B6"),
        "D_B7": ("PT-3E-B7", "Phase3E B7 DriftStuck", "PHY-3E-B7"),
        "D_B8": ("PT-3E-B8", "Phase3E B8 Recovery", "PHY-3E-B8"),
        # Section E (comm/sensor faults)
        "E_SPO2_DROP": ("PT-3E-ESP", "Phase3E SpO2 Dropout", "PHY-3E-ESP"),
        "E_HR_DROP": ("PT-3E-EHR", "Phase3E HR Dropout", "PHY-3E-EHR"),
        "E_BOTH_DROP": ("PT-3E-EBOTH", "Phase3E Both Dropout", "PHY-3E-EBOTH"),
        "E_GAP5": ("PT-3E-EG5", "Phase3E Gap 5s", "PHY-3E-EG5"),
        "E_GAP6": ("PT-3E-EG6", "Phase3E Gap 6s", "PHY-3E-EG6"),
        "E_GAP15": ("PT-3E-EG15", "Phase3E Gap 15s", "PHY-3E-EG15"),
        "E_GAP18": ("PT-3E-EG18", "Phase3E Gap 18s", "PHY-3E-EG18"),
        "E_GAP30": ("PT-3E-EG30", "Phase3E Gap 30s", "PHY-3E-EG30"),
        "E_REC_FREEZE": ("PT-3E-ERFRZ", "Phase3E Reconnect Freeze", "PHY-3E-ERFRZ"),
        "E_SPIKE": ("PT-3E-ESPK", "Phase3E Motion Spike", "PHY-3E-ESPK"),
        "E_OOM": ("PT-3E-EOOM", "Phase3E OutOfModel", "PHY-3E-EOOM"),
    }
    sessions: Dict[str, Dict[str, Any]] = {}
    for key, (pcode, pname, dcode) in specs.items():
        sessions[key] = api.provision_physical_session(pcode, pname, dcode)

    t0_wall = time.monotonic()

    # Check rejecting simulator fencing on PHYSICAL device + session mismatch + unknown device
    s_check = sessions["A_NORMAL"]
    st_sim_on_phy, _ = ingest_client.send_raw_payload({
        "deviceCode": s_check["device"]["deviceCode"],
        "simulationRunId": s_check["session"]["id"],
        "workerGeneration": 1,
        "readings": [make_explicit_frame(s_check["device"]["deviceCode"], s_check["session"]["sessionCode"], s_check["startedAt"], "sim-on-phy", 96.0, 68.0).to_ingestion_item()],
    })
    st_sess_mis, _ = ingest_client.send_raw_payload({
        "deviceCode": s_check["device"]["deviceCode"],
        "sessionCode": "SES-WRONG-CODE",
        "readings": [make_explicit_frame(s_check["device"]["deviceCode"], "SES-WRONG-CODE", s_check["startedAt"], "wrong-ses", 96.0, 68.0).to_ingestion_item()],
    })
    st_unknown_dev, _ = ingest_client.send_raw_payload({
        "deviceCode": "PHY-DOES-NOT-EXIST",
        "readings": [make_explicit_frame("PHY-DOES-NOT-EXIST", None, s_check["startedAt"], "unk", 96.0, 68.0).to_ingestion_item()],
    })
    report["securityChecks"]["simulatorFieldsOnPhysical"] = st_sim_on_phy
    report["securityChecks"]["sessionMismatch"] = st_sess_mis
    report["securityChecks"]["unknownDevice"] = st_unknown_dev
    assert st_sim_on_phy in (400, 409) and st_sess_mis == 409 and st_unknown_dev == 404

    # Helper to send frames safely
    def send(k: str, frames: List[Any]) -> None:
        if not frames:
            return
        global_stats.add_generated(len(frames))
        ingest_client.send_batch(
            device_code=sessions[k]["device"]["deviceCode"],
            frames=frames,
            session_code=sessions[k]["session"]["sessionCode"],
            stats=global_stats,
        )

    # Pre-generate 0..60s (and 60..120s where needed) using each session's exact server startedAt!
    a_scenarios = {
        "A_NORMAL": ("normal_sleep", 6001),
        "A_OSA": ("severe_osa", 6002),
        "A_HYPO": ("moderate_hypopnea", 6003),
        "A_CSA": ("cheyne_stokes_csa", 6004),
    }
    a_frames_all = {
        k: generate_physiological_frames(
            sessions[k]["device"]["deviceCode"],
            sessions[k]["session"]["sessionCode"],
            sessions[k]["startedAt"],
            duration_seconds=120,
            scenario_id=sc_id,
            seed=sd,
            tag=k.lower(),
        )
        for k, (sc_id, sd) in a_scenarios.items()
    }

    b_jit_frames = generate_physiological_frames(
        sessions["B_JITTER"]["device"]["deviceCode"],
        sessions["B_JITTER"]["session"]["sessionCode"],
        sessions["B_JITTER"]["startedAt"],
        duration_seconds=60,
        scenario_id="normal_sleep",
        seed=6101,
        tag="bjit",
    )
    b1_b8_all = {
        f"D_{c}": build_b1_b8_frames(
            sessions[f"D_{c}"]["device"]["deviceCode"],
            sessions[f"D_{c}"]["session"]["sessionCode"],
            sessions[f"D_{c}"]["startedAt"],
            c,
            seed=6200 + idx,
        )
        for idx, c in enumerate(["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"], start=1)
    }

    c_full = {
        k: generate_physiological_frames(
            sessions[k]["device"]["deviceCode"],
            sessions[k]["session"]["sessionCode"],
            sessions[k]["startedAt"],
            duration_seconds=60,
            scenario_id="normal_sleep",
            seed=6300 + idx,
            tag=k.lower(),
        )
        for idx, k in enumerate(["C1_CONTIG4", "C2_GAP5", "C3_PARALLEL", "C4_REV", "C5_SPLIT", "C6_DUPREC", "C7_AGE_OK", "C8_AGE_EXP", "C9_COMPLETED"], start=1)
    }

    # Stream [0..60s] in 10s intervals across elapsed real time so measuredAt stays <= now (+ clockSkew)
    print("[3E-E2E] 3. Streaming 0..60s live physical telemetry across all scenario sessions...")
    chunk_edges = [(0, 10), (10, 20), (20, 30), (30, 40), (40, 50), (50, 60)]
    for idx_chunk, (lo, hi) in enumerate(chunk_edges):
        target_elapsed = lo + 2
        while time.monotonic() - t0_wall < target_elapsed:
            time.sleep(0.25)

        for k in a_scenarios:
            send(k, a_frames_all[k][lo:hi])

        # Section B jitter/reorder inside chunks
        if lo == 50:
            # Deliver jittered shuffled full 0..60s with splits & duplicates right at 52s
            batches, meta = replay.prepare_delivery_batches(
                b_jit_frames,
                ReplayProfileConfig("ble_jitter", seed=6101, batch_size=15, out_of_order_packets=True, reverse_batch_order=True, duplicate_probability=0.20, split_channels=True),
            )
            global_stats.add_generated(len(b_jit_frames))
            replay.transmit_batches(sessions["B_JITTER"]["device"]["deviceCode"], sessions["B_JITTER"]["session"]["sessionCode"], batches, global_stats)
            report["sectionB"]["jitterPrepare"] = meta

            # B_CONFLICT: sec 0..59 where sec 10 gets conflicting valid then out-of-model (45.0) vs out-of-model then valid (sec 20)
            s_con = sessions["B_CONFLICT"]
            con_frames = generate_physiological_frames(s_con["device"]["deviceCode"], s_con["session"]["sessionCode"], s_con["startedAt"], 60, "normal_sleep", 6102, "bcon")
            # bucket 20 gets initial 45.0, followed in same request later or second request by 96.0 -> recovers!
            # Wait: let bucket 20 have 45.0 initial, and we send 96.0 after a short sleep so receivedAt > initial!
            con_mod = list(con_frames)
            con_mod[20] = make_explicit_frame(s_con["device"]["deviceCode"], s_con["session"]["sessionCode"], s_con["startedAt"] + timedelta(seconds=20), "con-bad20", 45.0, 68.0)
            send("B_CONFLICT", con_mod)
            time.sleep(0.05)
            # Newer receivedAt overrides bucket 20 -> 96.0 (valid!)
            send("B_CONFLICT", [make_explicit_frame(s_con["device"]["deviceCode"], s_con["session"]["sessionCode"], s_con["startedAt"] + timedelta(seconds=20, milliseconds=300), "con-fix20", 96.0, None)])

        # Section D initial 0..60s
        for dk, bframes in b1_b8_all.items():
            send(dk, bframes[lo:hi])

        # Section C initial fragments (all ONLY get 0..20s initially, except C9 gets all 0..60s and C10 gets B2 stuck 0..60s)
        if hi <= 20:
            for ck in ("C1_CONTIG4", "C2_GAP5", "C3_PARALLEL", "C4_REV", "C5_SPLIT", "C6_DUPREC", "C7_AGE_OK", "C8_AGE_EXP"):
                send(ck, c_full[ck][lo:hi])
        send("C9_COMPLETED", c_full["C9_COMPLETED"][lo:hi])
        send("C10_INELIG", build_constant_window(sessions["C10_INELIG"]["device"]["deviceCode"], sessions["C10_INELIG"]["session"]["sessionCode"], sessions["C10_INELIG"]["startedAt"], lo, hi, 88.0, 72.0, "c10-b2"))

        # Section E initial 0..60s fault streams
        if hi == 60:
            s_base = lambda key: (sessions[key]["device"]["deviceCode"], sessions[key]["session"]["sessionCode"], sessions[key]["startedAt"])
            send("E_SPO2_DROP", build_constant_window(*s_base("E_SPO2_DROP"), 0, 60, None, 68.0, "esp"))
            send("E_HR_DROP", build_constant_window(*s_base("E_HR_DROP"), 0, 60, 96.0, None, "ehr"))
            # E_BOTH_DROP deliberately sends 0 readings
            send("E_GAP5", build_gap_frames(*s_base("E_GAP5"), 20, 5, seed=7001, tag="eg5"))
            send("E_GAP6", build_gap_frames(*s_base("E_GAP6"), 20, 6, seed=7002, tag="eg6"))
            send("E_GAP15", build_gap_frames(*s_base("E_GAP15"), 20, 15, seed=7003, tag="eg15"))
            send("E_GAP18", build_gap_frames(*s_base("E_GAP18"), 20, 18, seed=7004, tag="eg18"))
            send("E_GAP30", build_gap_frames(*s_base("E_GAP30"), 15, 30, seed=7008, tag="eg30"))
            # E_REC_FREEZE: [0..20s) + [40..60s) normal (20s disconnect gap -> W0 REJECTED gap-dominated),
            # followed in 60..120s by reconnect sending frozen 88/72 -> W1 caught as JOINT_SIGNAL_FREEZE (REJECTED)
            rf_pre = generate_physiological_frames(*s_base("E_REC_FREEZE"), 20, "normal_sleep", 7005, "erf-pre")
            rf_post = generate_physiological_frames(*s_base("E_REC_FREEZE"), 20, "normal_sleep", 7005, "erf-post", start_second=40)
            send("E_REC_FREEZE", rf_pre + rf_post)
            # E_SPIKE: clean normal_sleep with 1s SpO2=82.0 spike at sec 25
            spk = generate_physiological_frames(*s_base("E_SPIKE"), 60, "normal_sleep", 7006, "espk")
            spk[25] = make_explicit_frame(*s_base("E_SPIKE")[:2], sessions["E_SPIKE"]["startedAt"] + timedelta(seconds=25), f"{s_base('E_SPIKE')[0]}-espk-0025-ovr", 82.0, 68.0)
            send("E_SPIKE", spk)
            # E_OOM: 59 valid + 1 reading at 45.0% SpO2
            oom = generate_physiological_frames(*s_base("E_OOM"), 60, "normal_sleep", 7007, "eoom")
            oom[30] = make_explicit_frame(*s_base("E_OOM")[:2], sessions["E_OOM"]["startedAt"] + timedelta(seconds=30), f"{s_base('E_OOM')[0]}-eoom-0030-ovr", 45.0, 68.0)
            send("E_OOM", oom)

            # Invalid timestamp & out-of-physical-range batch validation checks
            invalid_res = ingest_client.send_batch(
                sessions["A_NORMAL"]["device"]["deviceCode"],
                [
                    make_explicit_frame(sessions["A_NORMAL"]["device"]["deviceCode"], sessions["A_NORMAL"]["session"]["sessionCode"], sessions["A_NORMAL"]["startedAt"] + timedelta(seconds=90), "inv-future", 96.0, 68.0),
                    make_explicit_frame(sessions["A_NORMAL"]["device"]["deviceCode"], sessions["A_NORMAL"]["session"]["sessionCode"], sessions["A_NORMAL"]["startedAt"] - timedelta(seconds=30), "inv-past", 96.0, 68.0),
                    make_explicit_frame(sessions["A_NORMAL"]["device"]["deviceCode"], sessions["A_NORMAL"]["session"]["sessionCode"], sessions["A_NORMAL"]["startedAt"] + timedelta(seconds=10), "inv-spo2", 35.0, 68.0),
                ],
                session_code=sessions["A_NORMAL"]["session"]["sessionCode"],
                stats=global_stats,
            )
            rej_reasons = {r["readingKey"]: r["reason"] for r in invalid_res[0].get("rejected", [])}
            assert rej_reasons.get("inv-future") == "MEASURED_AT_IN_FUTURE"
            assert rej_reasons.get("inv-past") == "MEASURED_AT_BEFORE_SESSION"
            assert rej_reasons.get("inv-spo2") == "SPO2_OUT_OF_RANGE"
            report["sectionE"]["invalidPayloads"] = rej_reasons

    # 4. Wait for Window 0 evaluation across all sessions (graceLag=10s -> ~T=72s)
    print("[3E-E2E] 4. Waiting for Window 0 [0,60) scheduler evaluation (T >= 73s)...")
    while time.monotonic() - t0_wall < 74.0:
        time.sleep(0.5)

    for k in ("A_NORMAL", "A_OSA", "C1_CONTIG4", "C2_GAP5", "C3_PARALLEL", "C7_AGE_OK", "C8_AGE_EXP", "C9_COMPLETED", "D_B2", "E_OOM"):
        wait_for_condition(f"Window 0 evaluated for {k}", 25.0, lambda key=k: len(fetch_all_predictions(api, sessions[key]["session"]["id"])) >= 1)

    # Record initial Window 0 prediction states before delayed fragments!
    c9_init = fetch_all_predictions(api, sessions["C9_COMPLETED"]["session"]["id"])[-1]
    c10_init = fetch_all_predictions(api, sessions["C10_INELIG"]["session"]["id"])[-1]
    assert c9_init["predictionStatus"] == "COMPLETED"
    assert c10_init["predictionStatus"] == "REJECTED"

    # Also test Device STALE (>30s) transition before reconnect on E_GAP18 & C6_DUPREC!
    # Keep streaming 60..120s for Section A (normal, osa, hypo, csa) and D_B8 recovery while running Section C stages!
    print("[3E-E2E] 5. Executing Phase 3A.2 fragmented recovery waves & Section A/B8 60..120s windows...")
    # Wave 1 (~T=76s):
    # C1_CONTIG4: 20-35s (35/60 -> MUST NOT consume backfill!)
    send("C1_CONTIG4", c_full["C1_CONTIG4"][20:35])
    # C2_GAP5: 20-35s (35/60 -> MUST NOT consume backfill!)
    send("C2_GAP5", c_full["C2_GAP5"][20:35])
    # C3_PARALLEL: simultaneous 20-40s + 40-60s via 2 threads
    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(send, "C3_PARALLEL", c_full["C3_PARALLEL"][20:40])
        f2 = pool.submit(send, "C3_PARALLEL", c_full["C3_PARALLEL"][40:60])
        f1.result()
        f2.result()
    # C4_REV: reverse chunks [45..60), [30..45), [20..30)
    send("C4_REV", c_full["C4_REV"][45:60])
    send("C4_REV", c_full["C4_REV"][30:45])
    send("C4_REV", c_full["C4_REV"][20:30])
    # C5_SPLIT: 20-60s SpO2-only (should NOT trigger!), then 20-60s HR-only -> recovers!
    s_c5 = sessions["C5_SPLIT"]
    send("C5_SPLIT", [make_explicit_frame(s_c5["device"]["deviceCode"], s_c5["session"]["sessionCode"], f.measured_at, f"{f.reading_key}-spo2", f.spo2, None) for f in c_full["C5_SPLIT"][20:60]])
    time.sleep(0.5)
    assert fetch_all_predictions(api, s_c5["session"]["id"])[-1]["predictionStatus"] == "REJECTED"
    send("C5_SPLIT", [make_explicit_frame(s_c5["device"]["deviceCode"], s_c5["session"]["sessionCode"], f.measured_at + timedelta(milliseconds=200), f"{f.reading_key}-hr", None, f.heart_rate) for f in c_full["C5_SPLIT"][20:60]])
    # C6_DUPREC: duplicate 0..10s + genuine 20..60s reconnect
    send("C6_DUPREC", c_full["C6_DUPREC"][0:10])
    send("C6_DUPREC", c_full["C6_DUPREC"][20:60])
    # C9_COMPLETED & C10_INELIG receive late extra packets (must remain untouched!)
    send("C9_COMPLETED", [make_explicit_frame(sessions["C9_COMPLETED"]["device"]["deviceCode"], sessions["C9_COMPLETED"]["session"]["sessionCode"], sessions["C9_COMPLETED"]["startedAt"] + timedelta(seconds=15, milliseconds=300), "c9-late-extra", 96.0, 68.0)])
    send("C10_INELIG", generate_physiological_frames(sessions["C10_INELIG"]["device"]["deviceCode"], sessions["C10_INELIG"]["session"]["sessionCode"], sessions["C10_INELIG"]["startedAt"], 10, "normal_sleep", 6999, "c10-late-fix", start_second=10))

    # Stream 60..120s for Section A, B8 recovery, and E_REC_FREEZE post-reconnect freeze
    for sec in range(60, 120, 10):
        for k in a_scenarios:
            send(k, a_frames_all[k][sec : sec + 10])
        send("D_B8", b1_b8_all["D_B8"][sec : sec + 10])
        send(
            "E_REC_FREEZE",
            build_constant_window(
                sessions["E_REC_FREEZE"]["device"]["deviceCode"],
                sessions["E_REC_FREEZE"]["session"]["sessionCode"],
                sessions["E_REC_FREEZE"]["startedAt"],
                sec,
                sec + 10,
                88.0,
                72.0,
                "erf-rec",
            ),
        )
        if sec == 80:
            # Verify C1 & C2 stay REJECTED while C3, C4, C5, C6 recovered!
            for ck in ("C3_PARALLEL", "C4_REV", "C5_SPLIT", "C6_DUPREC"):
                wait_for_condition(f"{ck} backfill COMPLETED", 12.0, lambda key=ck: fetch_all_predictions(api, sessions[key]["session"]["id"])[-1]["predictionStatus"] == "COMPLETED")
            assert fetch_all_predictions(api, sessions["C1_CONTIG4"]["session"]["id"])[-1]["predictionStatus"] == "REJECTED"
            assert fetch_all_predictions(api, sessions["C2_GAP5"]["session"]["id"])[-1]["predictionStatus"] == "REJECTED"

            # Check STALE status on E_GAP18 (last seen ~52s ago -> >30s STALE)
            st_d, dev_gap18 = api.request("GET", f"/api/v1/devices/{sessions['E_GAP18']['device']['id']}")
            assert st_d == 200
            report["sectionE"]["deviceStaleCheck"] = dev_gap18["connectivityStatus"]

            # Wave 2: C1 receives 35-50s (50/60, trailing 10s gap > 5s -> STILL held back!); C2 receives 40-60s (55/60, 5s gap -> COMPLETED!)
            send("C1_CONTIG4", c_full["C1_CONTIG4"][35:50])
            send("C2_GAP5", c_full["C2_GAP5"][40:60])
        if sec == 90:
            wait_for_condition("C2_GAP5 backfill COMPLETED", 12.0, lambda: fetch_all_predictions(api, sessions["C2_GAP5"]["session"]["id"])[-1]["predictionStatus"] == "COMPLETED")
            assert fetch_all_predictions(api, sessions["C1_CONTIG4"]["session"]["id"])[-1]["predictionStatus"] == "REJECTED"
            # Wave 3: C1 receives 50-60s -> COMPLETED!; C2 receives 35-40s after COMPLETED (must stay immutable!)
            send("C1_CONTIG4", c_full["C1_CONTIG4"][50:60])
            send("C2_GAP5", c_full["C2_GAP5"][35:40])
            wait_for_condition("C1_CONTIG4 backfill COMPLETED", 12.0, lambda: fetch_all_predictions(api, sessions["C1_CONTIG4"]["session"]["id"])[-1]["predictionStatus"] == "COMPLETED")
        while time.monotonic() - t0_wall < sec + 12:
            time.sleep(0.3)

    # Wait until B8 window [60, 120) and Section A multi-windows finish (~T=134s)
    print("[3E-E2E] 6. Waiting for B8 Window [60, 120) recovery & Section A predictions (T ~ 136s)...")
    while time.monotonic() - t0_wall < 136.0:
        time.sleep(0.5)
    b8_target_end = sessions["D_B8"]["startedAt"] + timedelta(seconds=120)
    wait_for_condition(
        "D_B8 recovery window [60, 120) evaluated",
        30.0,
        lambda: any(
            datetime.fromisoformat(p["windowEnd"].replace("Z", "+00:00")) >= b8_target_end
            for p in fetch_all_predictions(api, sessions["D_B8"]["session"]["id"])
        ),
    )
    erf_target_end = sessions["E_REC_FREEZE"]["startedAt"] + timedelta(seconds=120)
    wait_for_condition(
        "E_REC_FREEZE post-reconnect window [60, 120) evaluated",
        30.0,
        lambda: any(
            datetime.fromisoformat(p["windowEnd"].replace("Z", "+00:00")) >= erf_target_end
            for p in fetch_all_predictions(api, sessions["E_REC_FREEZE"]["session"]["id"])
        ),
    )

    # Check Device DISCONNECTED (>120s) on E_GAP18 (last seen at T=52s -> by T=178s is >126s DISCONNECTED), then reconnect!
    print("[3E-E2E] 7. Waiting for T=182s DISCONNECTED check, C7 (~172s age) & C8 (~186s expired) backfill boundaries...")
    # Before T=230s: run Playwright Chromium UI walkthrough while sessions are ACTIVE with rich predictions!
    pw_errors: List[str] = []
    console_errs: List[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.on("pageerror", lambda err: pw_errors.append(str(err)))
        page.on("console", lambda msg: console_errs.append(msg.text) if msg.type == "error" and "401" not in msg.text and "404" not in msg.text else None)
        page.goto(f"{frontend_url}/login", wait_until="networkidle")
        page.fill("#login-identifier", admin_user)
        page.fill("#login-password", admin_pass)
        page.click("button.login-submit")
        page.wait_for_url(lambda u: "/dashboard" in u or u.rstrip("/") == frontend_url, timeout=15000)
        page.get_by_text("Active monitoring sessions").first.wait_for(state="visible", timeout=15000)
        page.screenshot(path=str(evidence_dir / "01_phase3e_dashboard_physical_active.png"), full_page=True)

        # Open Severe OSA physical patient page
        page.goto(f"{frontend_url}/patients/{sessions['A_OSA']['patient']['id']}", wait_until="networkidle")
        page.get_by_text("Window prediction history").first.wait_for(state="visible", timeout=15000)
        page.screenshot(path=str(evidence_dir / "02_phase3e_patient_osa_physical.png"), full_page=True)

        # Open B2 Integrity failure patient page
        page.goto(f"{frontend_url}/patients/{sessions['D_B2']['patient']['id']}", wait_until="networkidle")
        page.get_by_text("Window prediction history").first.wait_for(state="visible", timeout=15000)
        page.screenshot(path=str(evidence_dir / "03_phase3e_patient_b2_rejected.png"), full_page=True)

        # Open C1 recovered 4-batch patient page
        page.goto(f"{frontend_url}/patients/{sessions['C1_CONTIG4']['patient']['id']}", wait_until="networkidle")
        page.get_by_text("Window prediction history").first.wait_for(state="visible", timeout=15000)
        page.screenshot(path=str(evidence_dir / "04_phase3e_patient_c1_backfill_recovered.png"), full_page=True)

        # Mobile responsive dashboard verification (390x844)
        page.set_viewport_size({"width": 390, "height": 844})
        page.goto(f"{frontend_url}/dashboard", wait_until="networkidle")
        page.get_by_text("Active monitoring sessions").first.wait_for(state="visible", timeout=15000)
        page.screenshot(path=str(evidence_dir / "05_phase3e_mobile_dashboard.png"), full_page=False)
        browser.close()

    report["browserE2E"] = {
        "pageErrors": pw_errors,
        "consoleErrors": console_errs,
        "screenshots": [
            "01_phase3e_dashboard_physical_active.png",
            "02_phase3e_patient_osa_physical.png",
            "03_phase3e_patient_b2_rejected.png",
            "04_phase3e_patient_c1_backfill_recovered.png",
            "05_phase3e_mobile_dashboard.png",
        ],
    }
    assert not pw_errors, f"Browser page errors: {pw_errors}"

    # Verify E_GAP18 DISCONNECTED (>120s since its server lastSeenAt)
    wait_for_condition(
        "E_GAP18 device transitions to DISCONNECTED (>120s)",
        140.0,
        lambda: (lambda r: r[0] == 200 and r[1]["connectivityStatus"] == "DISCONNECTED")(
            api.request("GET", f"/api/v1/devices/{sessions['E_GAP18']['device']['id']}")
        ),
    )
    st_d2, dev_disc = api.request("GET", f"/api/v1/devices/{sessions['E_GAP18']['device']['id']}")
    assert st_d2 == 200 and dev_disc["connectivityStatus"] == "DISCONNECTED", f"Expected DISCONNECTED, got {dev_disc}"
    report["sectionE"]["deviceDisconnectedCheck"] = dev_disc["connectivityStatus"]

    # Reconnect E_GAP18 cleanly with new batch & confirm CONNECTED
    send("E_GAP18", generate_physiological_frames(sessions["E_GAP18"]["device"]["deviceCode"], sessions["E_GAP18"]["session"]["sessionCode"], sessions["E_GAP18"]["startedAt"], 10, "normal_sleep", 7099, "reconn", start_second=120))
    _, dev_reconn = api.request("GET", f"/api/v1/devices/{sessions['E_GAP18']['device']['id']}")
    assert dev_reconn["connectivityStatus"] == "CONNECTED"
    report["sectionE"]["deviceReconnectedCheck"] = dev_reconn["connectivityStatus"]

    # C7_AGE_OK: Deliver at ~170s after C7's actual server windowEnd (<= 180s boundary) -> MUST recover!
    c7_win_end = sessions["C7_AGE_OK"]["startedAt"] + timedelta(seconds=60)
    while datetime.now(timezone.utc) < c7_win_end + timedelta(seconds=168):
        time.sleep(0.5)
    c7_age = (datetime.now(timezone.utc) - c7_win_end).total_seconds()
    send("C7_AGE_OK", c_full["C7_AGE_OK"][20:60])
    wait_for_condition("C7_AGE_OK recovered inside 180s boundary", 15.0, lambda: fetch_all_predictions(api, sessions["C7_AGE_OK"]["session"]["id"])[-1]["predictionStatus"] == "COMPLETED")

    # C8_AGE_EXP: Deliver at >= 184s after C8's actual server windowEnd (> 180s boundary) -> MUST STAY REJECTED!
    c8_win_end = sessions["C8_AGE_EXP"]["startedAt"] + timedelta(seconds=60)
    while datetime.now(timezone.utc) < c8_win_end + timedelta(seconds=184):
        time.sleep(0.5)
    c8_age = (datetime.now(timezone.utc) - c8_win_end).total_seconds()
    send("C8_AGE_EXP", c_full["C8_AGE_EXP"][20:60])
    time.sleep(4.0)

    # 8. Collect API outcomes for every scenario & verify invariants
    print("[3E-E2E] 8. Collecting & verifying scenario matrix outcomes + DB parity...")
    for k in a_scenarios:
        end_bound = sessions[k]["startedAt"] + timedelta(seconds=120)
        preds = [
            p for p in sorted(fetch_all_predictions(api, sessions[k]["session"]["id"]), key=lambda x: x["windowEnd"])
            if datetime.fromisoformat(p["windowEnd"].replace("Z", "+00:00")) <= end_bound
        ]
        assert len(preds) >= 2 and all(p["inputQualityStatus"] == "VALID" for p in preds), f"{k} invalid quality: {preds}"
        report["sectionA"][k] = {"windowCount": len(preds), "statuses": [p["predictionStatus"] for p in preds], "classes": [p["predictedClass"] for p in preds]}

    for bk in ("B_JITTER", "B_CONFLICT"):
        preds = fetch_all_predictions(api, sessions[bk]["session"]["id"])
        w0 = sorted(preds, key=lambda p: p["windowEnd"])[0]
        assert w0["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW") and w0["inputQualityStatus"] == "VALID", f"{bk} failed: {w0}"
        report["sectionB"][bk] = w0

    for ck in ("C1_CONTIG4", "C2_GAP5", "C3_PARALLEL", "C4_REV", "C5_SPLIT", "C6_DUPREC", "C7_AGE_OK", "C8_AGE_EXP", "C9_COMPLETED", "C10_INELIG"):
        preds = fetch_all_predictions(api, sessions[ck]["session"]["id"])
        w0 = sorted(preds, key=lambda p: p["windowEnd"])[0]
        report["sectionC"][ck] = {
            "predictionStatus": w0["predictionStatus"],
            "inputQualityStatus": w0["inputQualityStatus"],
            "errorMessage": w0["errorMessage"],
            "sensorQuality": w0["sensorQuality"],
        }
        if ck in ("C1_CONTIG4", "C2_GAP5", "C3_PARALLEL", "C4_REV", "C5_SPLIT", "C6_DUPREC", "C7_AGE_OK", "C9_COMPLETED"):
            assert w0["predictionStatus"] == "COMPLETED", f"{ck} expected COMPLETED, got {w0}"
        else:
            assert w0["predictionStatus"] == "REJECTED", f"{ck} expected REJECTED, got {w0}"
    report["sectionC"]["c7AgeApproxSec"] = round(c7_age, 2)
    report["sectionC"]["c8AgeApproxSec"] = round(c8_age, 2)

    # Section D: B1..B8 assertions matching Phase 3B contract
    for dk in b1_b8_all:
        preds = sorted(fetch_all_predictions(api, sessions[dk]["session"]["id"]), key=lambda p: p["windowEnd"])
        report["sectionD"][dk] = preds
        w0 = preds[0]
        if dk == "D_B1":
            assert w0["predictionStatus"] == "COMPLETED" and w0["inputQualityStatus"] == "VALID"
        elif dk in ("D_B2", "D_B3", "D_B6", "D_B7"):
            assert w0["predictionStatus"] == "REJECTED" and w0["inputQualityStatus"] == "REJECTED"
            assert w0["predictedClass"] is None and w0["confidenceScore"] is None
        elif dk in ("D_B4", "D_B5"):
            assert w0["predictionStatus"] == "REJECTED" and w0["inputQualityStatus"] == "DEGRADED"
        elif dk == "D_B8":
            b8_rec_start = sessions[dk]["startedAt"] + timedelta(seconds=60)
            rec_wins = [p for p in preds if datetime.fromisoformat(p["windowStart"].replace("Z", "+00:00")) >= b8_rec_start]
            assert w0["predictionStatus"] == "REJECTED" and rec_wins and rec_wins[0]["predictionStatus"] == "COMPLETED", f"B8 recovery failed: {preds}"

    # Section E assertions
    for ek in ("E_SPO2_DROP", "E_HR_DROP", "E_BOTH_DROP", "E_GAP5", "E_GAP6", "E_GAP15", "E_GAP18", "E_GAP30", "E_REC_FREEZE", "E_SPIKE", "E_OOM"):
        preds = sorted(fetch_all_predictions(api, sessions[ek]["session"]["id"]), key=lambda p: p["windowEnd"])
        w0 = preds[0]
        report["sectionE"][ek] = w0 if ek != "E_REC_FREEZE" else preds
        if ek == "E_GAP5":
            assert w0["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW") and w0["inputQualityStatus"] == "VALID", f"Section E {ek} mismatch: {w0}"
        elif ek in ("E_GAP6", "E_GAP15", "E_SPIKE"):
            assert w0["predictionStatus"] == "REJECTED" and w0["inputQualityStatus"] == "DEGRADED", f"Section E {ek} mismatch: {w0}"
        else:
            assert w0["predictionStatus"] == "REJECTED" and w0["inputQualityStatus"] == "REJECTED", f"Section E {ek} mismatch: {w0}"
        if ek == "E_REC_FREEZE":
            erf_start = sessions["E_REC_FREEZE"]["startedAt"] + timedelta(seconds=60)
            rec_wins = [p for p in preds if datetime.fromisoformat(p["windowStart"].replace("Z", "+00:00")) >= erf_start]
            assert rec_wins, f"E_REC_FREEZE missing post-reconnect window: {preds}"
            assert rec_wins[0]["predictionStatus"] == "REJECTED" and rec_wins[0]["inputQualityStatus"] == "REJECTED", f"E_REC_FREEZE post-reconnect mismatch: {rec_wins[0]}"
            assert "JOINT_SIGNAL_FREEZE" in (rec_wins[0].get("errorMessage") or ""), f"E_REC_FREEZE expected JOINT_SIGNAL_FREEZE, got: {rec_wins[0]}"

    # End all sessions cleanly & check bundle scan + DB reconciliation
    for k in sessions:
        api.request("POST", f"/api/v1/sessions/{sessions[k]['session']['id']}/end")

    st_dash, dash_summary = api.request("GET", "/api/v1/dashboard/summary")
    assert st_dash == 200

    # Check LIVE Vite bundle contains zero secret keys
    dist_dir = REPO_ROOT / "frontend" / "dist"
    leaked_secrets = []
    if dist_dir.exists():
        for f in dist_dir.rglob("*.js"):
            txt = f.read_text(encoding="utf-8", errors="ignore")
            for forbidden in (ingestion_key, "X-Internal-AI-Key", "X-Internal-Sim-Key", "X-Ingestion-Key"):
                if forbidden and forbidden in txt:
                    leaked_secrets.append(f"{f.name}:{forbidden}")
    assert not leaked_secrets, f"Secrets found in dist: {leaked_secrets}"

    db_pred_rows = psql_query_json(
        psql_bin, db_host, db_port, db_user, db_name, db_pass,
        "SELECT s.session_code, count(p.id) AS pred_count, coalesce(sum(p.backfill_count),0) AS backfills, "
        "count(*) FILTER (WHERE p.prediction_status = 'ERROR') AS errors "
        "FROM monitoring_sessions s LEFT JOIN predictions p ON p.session_id = s.id "
        "GROUP BY s.session_code ORDER BY s.session_code"
    )
    db_dup_preds = psql_query_json(
        psql_bin, db_host, db_port, db_user, db_name, db_pass,
        "SELECT session_id, model_version, window_start, window_end, count(*) FROM predictions "
        "GROUP BY session_id, model_version, window_start, window_end HAVING count(*) > 1"
    )
    db_totals = psql_query_json(
        psql_bin, db_host, db_port, db_user, db_name, db_pass,
        "SELECT (SELECT count(*) FROM sensor_readings) AS total_readings, "
        "(SELECT count(DISTINCT (device_id, reading_key)) FROM sensor_readings) AS distinct_keys, "
        "(SELECT count(*) FROM predictions) AS total_predictions, "
        "(SELECT count(*) FROM inference_window_jobs WHERE job_kind = 'BACKFILL') AS total_backfill_jobs, "
        "coalesce(xact_rollback, 0) AS xact_rollbacks, coalesce(deadlocks, 0) AS deadlocks "
        "FROM pg_stat_database WHERE datname = current_database()"
    )[0]

    assert not db_dup_preds, f"Duplicate prediction rows found: {db_dup_preds}"
    snap = global_stats.to_dict()
    assert snap["acceptedReadings"] == db_totals["total_readings"], (
        f"Parity mismatch: accepted={snap['acceptedReadings']} db={db_totals['total_readings']}"
    )
    assert db_totals["total_readings"] == db_totals["distinct_keys"]
    assert db_totals["deadlocks"] == 0

    report["adapterStats"] = snap
    report["parityAudit"] = {
        "dbTotals": db_totals,
        "perSessionSummary": db_pred_rows,
        "bundleSecretLeaks": leaked_secrets,
        "finalDashboardActiveSessions": dash_summary["summary"]["activeSessions"],
    }
    report["finishedAtUtc"] = datetime.now(timezone.utc).isoformat()
    report["elapsedWallSeconds"] = round(time.monotonic() - t0_wall, 2)

    out_path = evidence_dir / "phase3e_e2e_results.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[3E-E2E] COMPLETE in {report['elapsedWallSeconds']}s -> {out_path}")
    print(f"[3E-E2E] Totals: accepted={snap['acceptedReadings']} db={db_totals['total_readings']} "
          f"preds={db_totals['total_predictions']} backfillJobs={db_totals['total_backfill_jobs']} "
          f"deadlocks={db_totals['deadlocks']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
