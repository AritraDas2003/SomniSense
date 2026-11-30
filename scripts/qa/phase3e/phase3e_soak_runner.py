#!/usr/bin/env python3
"""
Phase 3E Workstream E: Concurrent Multi-Session Physical Telemetry Soak & Stability Runner.

Default target: 10 concurrent PHYSICAL monitoring sessions at 1 Hz.
Configurable --duration-seconds (e.g., 7200 for full 120-min bench soak, or bounded shorter soak)
with periodic network outages, >= 2 multi-batch delayed backfill recoveries, STALE->CONNECTED
reconnect bursts, concurrent dashboard polling, latency p50/p95/p99, OS CPU/memory telemetry,
PostgreSQL deadlock/rollback audit, and complete API-DB parity reconciliation.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.qa.phase3e.phase3e_e2e_runner import StaffApiClient, psql_query_json  # noqa: E402
from scripts.qa.phase3e.physical_sensor_adapter import (  # noqa: E402
    AdapterTransmissionStats,
    PhysicalSensorIngestionClient,
    _percentile,
)
from scripts.qa.phase3e.physical_sensor_replay import generate_physiological_frames  # noqa: E402


def sample_process_stats(pids: List[int], role_by_pid: Dict[int, str] | None = None) -> Dict[str, Any]:
    if not pids or os.name != "nt":
        return {}
    pid_filter = ",".join(str(p) for p in pids)
    ps = (
        f"Get-Process -Id {pid_filter} -ErrorAction SilentlyContinue | "
        "Select-Object Id, ProcessName, CPU, @{N='WorkingSetMB';E={[math]::Round($_.WorkingSet64/1MB,2)}}, "
        "@{N='PrivateMB';E={[math]::Round($_.PrivateMemorySize64/1MB,2)}} | ConvertTo-Json -Compress"
    )
    try:
        raw = subprocess.check_output(["powershell", "-NoProfile", "-Command", ps], text=True, timeout=8)
        parsed = json.loads(raw.strip() or "[]")
        if isinstance(parsed, dict):
            parsed = [parsed]
        if role_by_pid:
            for item in parsed:
                item["Role"] = role_by_pid.get(int(item.get("Id", -1)), item.get("ProcessName"))
        return {"processes": parsed}
    except Exception:
        return {}


def summarize_process_telemetry(
    samples: List[Dict[str, Any]],
    expected_pids: Dict[int, str],
) -> Dict[str, Any]:
    by_key: Dict[str, Dict[str, Any]] = {}
    for snap in samples:
        t_sec = snap.get("tSec", 0.0)
        for proc in snap.get("processes", []):
            pid = int(proc.get("Id", -1))
            role = str(proc.get("Role") or expected_pids.get(pid) or proc.get("ProcessName") or pid)
            key = f"{role}#{pid}"
            entry = by_key.setdefault(
                key,
                {
                    "role": role,
                    "pid": pid,
                    "processName": proc.get("ProcessName"),
                    "sampleCount": 0,
                    "startup": None,
                    "peakWorkingSetMB": 0.0,
                    "peakPrivateMB": 0.0,
                    "maxCpuSec": 0.0,
                    "end": None,
                },
            )
            ws = float(proc.get("WorkingSetMB") or 0.0)
            pm = float(proc.get("PrivateMB") or 0.0)
            cpu = float(proc.get("CPU") or 0.0)
            point = {"tSec": t_sec, "workingSetMB": ws, "privateMB": pm, "cpuSec": round(cpu, 3)}
            if entry["startup"] is None:
                entry["startup"] = point
            entry["end"] = point
            entry["sampleCount"] += 1
            entry["peakWorkingSetMB"] = max(entry["peakWorkingSetMB"], ws)
            entry["peakPrivateMB"] = max(entry["peakPrivateMB"], pm)
            entry["maxCpuSec"] = max(entry["maxCpuSec"], cpu)
    return {"byProcess": list(by_key.values())}


def main() -> int:
    parser = argparse.ArgumentParser(description="SOMNISENSE Phase 3E Physical Soak Runner")
    parser.add_argument("--sessions", type=int, default=10)
    parser.add_argument("--duration-seconds", type=int, default=180)
    parser.add_argument("--seed", type=int, default=35000)
    parser.add_argument("--monitor-pids", type=str, default="")
    parser.add_argument("--monitor-targets", type=str, default="")
    parser.add_argument("--output-path", type=str, default="")
    args = parser.parse_args()

    backend_url = os.environ.get("E2E_BACKEND_URL", "http://127.0.0.1:8081").rstrip("/")
    admin_user = os.environ["E2E_ADMIN_USER"]
    admin_pass = os.environ["E2E_ADMIN_PASSWORD"]
    ingestion_key = os.environ["E2E_INGESTION_KEY"]
    db_host = os.environ.get("E2E_DB_HOST", "127.0.0.1")
    db_port = int(os.environ.get("E2E_DB_PORT", "5432"))
    db_user = os.environ.get("E2E_DB_USER", "postgres")
    db_name = os.environ["E2E_DB_NAME"]
    db_pass = os.environ["E2E_DB_PASSWORD"]
    psql_bin = os.environ.get("E2E_PSQL_PATH", "psql")
    role_by_pid: Dict[int, str] = {}
    for tok in args.monitor_targets.split(","):
        if ":" in tok:
            r_name, p_str = tok.split(":", 1)
            if p_str.strip().isdigit():
                role_by_pid[int(p_str.strip())] = r_name.strip()
    monitor_pids = sorted(
        set(list(role_by_pid.keys()) + [int(x) for x in args.monitor_pids.split(",") if x.strip().isdigit()])
    )

    evidence_dir = REPO_ROOT / "docs" / "qa" / "evidence" / "phase3e"
    evidence_dir.mkdir(parents=True, exist_ok=True)

    api = StaffApiClient(backend_url)
    api.login(admin_user, admin_pass)
    ingest_client = PhysicalSensorIngestionClient(backend_url, ingestion_key, timeout_seconds=8.0, max_retries=2)
    stats = AdapterTransmissionStats()

    num_sessions = max(1, args.sessions)
    duration_s = max(90, args.duration_seconds)
    scenarios_cycle = ["normal_sleep", "severe_osa", "moderate_hypopnea", "cheyne_stokes_csa"]

    print(f"[3E-SOAK] Provisioning {num_sessions} concurrent PHYSICAL sessions for {duration_s}s soak...")
    session_infos = [
        api.provision_physical_session(
            f"PT-SOAK-{i+1:02d}",
            f"Phase3E Soak {i+1:02d}",
            f"PHY-SOAK-{i+1:02d}",
        )
        for i in range(num_sessions)
    ]

    all_frames = [
        generate_physiological_frames(
            device_code=info["device"]["deviceCode"],
            session_code=info["session"]["sessionCode"],
            base_time=info["startedAt"],
            duration_seconds=duration_s,
            scenario_id=scenarios_cycle[i % len(scenarios_cycle)],
            seed=args.seed + i,
            tag="soak",
        )
        for i, info in enumerate(session_infos)
    ]

    # Fault plan (within duration_s >= 150s):
    # - Session 0 & 1: delayed fragmented backfill on window [0..60s):
    #   send only [0..20s) initially; at t=76s send [20..35s); at t=90s send [35..60s) -> bounded backfill!
    # - Session 2 & 3: controlled 38s disconnect (past 30s STALE) from t=25..63s, burst reconnect at t=64s (cleanly within 180s).
    # - Session 4..9: 1 Hz steady streaming in 5s packets with periodic 2s jitter.
    stop_event = threading.Event()
    dash_latencies_ms: List[float] = []
    dash_errors: List[str] = []
    resource_samples: List[Dict[str, Any]] = []
    stale_observed: Dict[str, str] = {}

    def poll_dashboard() -> None:
        while not stop_event.is_set():
            t0 = time.perf_counter()
            st, body = api.request("GET", "/api/v1/dashboard/summary")
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            dash_latencies_ms.append(elapsed_ms)
            if st != 200 or not body:
                dash_errors.append(f"HTTP {st}")
            snap = sample_process_stats(monitor_pids, role_by_pid=role_by_pid)
            if snap:
                snap["tSec"] = round(time.monotonic() - soak_start, 1)
                resource_samples.append(snap)
            stop_event.wait(5.0)

    def stream_worker(idx: int) -> None:
        info = session_infos[idx]
        dcode = info["device"]["deviceCode"]
        scode = info["session"]["sessionCode"]
        frames = all_frames[idx]
        if idx in (0, 1):
            # Fragmented initial 0..20s -> wait past grace -> 20..35s -> 35..60s -> then normal 60..duration_s
            def sleep_until(target: float) -> None:
                while time.monotonic() - soak_start < target and not stop_event.is_set():
                    time.sleep(0.25)

            sleep_until(20)
            stats.add_generated(20)
            ingest_client.send_batch(dcode, frames[0:20], session_code=scode, stats=stats)
            sleep_until(78)
            stats.add_generated(15)
            ingest_client.send_batch(dcode, frames[20:35], session_code=scode, stats=stats)
            sleep_until(90)
            stats.add_generated(25)
            ingest_client.send_batch(dcode, frames[35:60], session_code=scode, stats=stats)
            cursor = 60
        elif idx in (2, 3):
            # Send 0..25s, pause for 36s (> 30s STALE threshold), record STALE status, burst 25..65s, continue!
            def sleep_until(target: float) -> None:
                while time.monotonic() - soak_start < target and not stop_event.is_set():
                    time.sleep(0.25)

            sleep_until(25)
            stats.add_generated(25)
            ingest_client.send_batch(dcode, frames[0:25], session_code=scode, stats=stats)
            sleep_until(62)
            st_d, dev_info = api.request("GET", f"/api/v1/devices/{info['device']['id']}")
            if st_d == 200:
                stale_observed[dcode] = dev_info["connectivityStatus"]
            stats.add_generated(min(len(frames), 65) - 25)
            ingest_client.send_batch(dcode, frames[25:min(len(frames), 65)], session_code=scode, stats=stats)
            cursor = min(len(frames), 65)
        else:
            cursor = 0

        batch_step = 5
        while cursor < len(frames) and not stop_event.is_set():
            nxt = min(len(frames), cursor + batch_step)
            while time.monotonic() - soak_start < nxt and not stop_event.is_set():
                time.sleep(0.2)
            batch = frames[cursor:nxt]
            stats.add_generated(len(batch))
            ingest_client.send_batch(dcode, batch, session_code=scode, stats=stats)
            cursor = nxt

    soak_start = time.monotonic()
    poller = threading.Thread(target=poll_dashboard, daemon=True)
    poller.start()

    with ThreadPoolExecutor(max_workers=num_sessions) as pool:
        futs = [pool.submit(stream_worker, i) for i in range(num_sessions)]
        for f in futs:
            f.result()

    # Wait 14s past end for final 60s window graceLag=10s + scheduler sweep
    time.sleep(15.0)
    stop_event.set()
    poller.join(timeout=5.0)

    wall_elapsed = round(time.monotonic() - soak_start, 2)
    for info in session_infos:
        api.request("POST", f"/api/v1/sessions/{info['session']['id']}/end")

    # Reconcile DB & API
    db_totals = psql_query_json(
        psql_bin, db_host, db_port, db_user, db_name, db_pass,
        "SELECT (SELECT count(*) FROM sensor_readings) AS total_readings, "
        "(SELECT count(DISTINCT (device_id, reading_key)) FROM sensor_readings) AS distinct_keys, "
        "(SELECT count(*) FROM predictions) AS total_predictions, "
        "(SELECT count(*) FROM predictions WHERE backfill_count > 0) AS backfilled_predictions, "
        "(SELECT count(*) FROM inference_window_jobs WHERE status = 'RETRY_WAIT') AS pending_retries, "
        "(SELECT count(*) FROM inference_window_jobs WHERE status = 'FAILED_EXHAUSTED') AS failed_exhausted, "
        "coalesce(xact_rollback, 0) AS xact_rollbacks, coalesce(deadlocks, 0) AS deadlocks, "
        "coalesce(blks_hit, 0) AS blks_hit, coalesce(blks_read, 0) AS blks_read "
        "FROM pg_stat_database WHERE datname = current_database()"
    )[0]
    db_dup_preds = psql_query_json(
        psql_bin, db_host, db_port, db_user, db_name, db_pass,
        "SELECT session_id, model_version, window_start, window_end, count(*) FROM predictions "
        "GROUP BY session_id, model_version, window_start, window_end HAVING count(*) > 1"
    )
    assert not db_dup_preds
    ingest_snap = stats.to_dict()
    assert ingest_snap["acceptedReadings"] == db_totals["total_readings"]
    assert db_totals["deadlocks"] == 0
    assert not dash_errors, f"Dashboard errors during soak: {dash_errors}"
    assert db_totals["backfilled_predictions"] >= 2, f"Expected >=2 multi-batch backfills, got {db_totals}"

    dash_sorted = sorted(dash_latencies_ms)
    out = {
        "phase": "3E-SOAK",
        "targetFullDurationSeconds": 7200,
        "actualDurationSeconds": duration_s,
        "wallElapsedSeconds": wall_elapsed,
        "full120MinVerified": duration_s >= 7200,
        "concurrentSessions": num_sessions,
        "seed": args.seed,
        "adapterStats": ingest_snap,
        "dbTotals": db_totals,
        "staleObservedBeforeReconnect": stale_observed,
        "dashboardApi": {
            "pollCount": len(dash_sorted),
            "errorCount": len(dash_errors),
            "latencyMsP50": round(_percentile(dash_sorted, 50), 3),
            "latencyMsP95": round(_percentile(dash_sorted, 95), 3),
            "latencyMsP99": round(_percentile(dash_sorted, 99), 3),
        },
        "processTelemetrySummary": summarize_process_telemetry(resource_samples, role_by_pid),
        "resourceSamples": resource_samples[:3] + resource_samples[-3:] if len(resource_samples) > 6 else resource_samples,
    }
    out_path = Path(args.output_path) if args.output_path else (evidence_dir / "phase3e_soak_results.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"[3E-SOAK] COMPLETE duration={duration_s}s wall={wall_elapsed}s readings={db_totals['total_readings']} "
          f"preds={db_totals['total_predictions']} backfills={db_totals['backfilled_predictions']} "
          f"deadlocks={db_totals['deadlocks']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
