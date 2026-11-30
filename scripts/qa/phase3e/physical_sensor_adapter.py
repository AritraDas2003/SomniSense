"""
Protocol-independent Physical Sensor Adapter Contract for SOMNISENSE (Phase 3E Workstream A).

Separates:
1. Device-specific transport frame (raw packet / optional transport diagnostics kept off-wire)
2. NormalizedSensorFrame (protocol-independent canonical representation)
3. Canonical Phase 3A SensorDataContract classifier & Spring Boot ingestion mapper
4. Bounded HTTP transport client for POST /api/v1/ingestion/readings
"""

from __future__ import annotations

import json
import math
import re
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, Iterable, List, Optional, Tuple

READING_KEY_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{1,100}$")
MAX_BATCH_SIZE = 600

SPO2_STORAGE_MIN = 40.0
SPO2_STORAGE_MAX = 100.0
SPO2_MODEL_MIN = 50.0
SPO2_MODEL_MAX = 100.0

HR_STORAGE_MIN = 20.0
HR_STORAGE_MAX = 250.0
HR_MODEL_MIN = 30.0
HR_MODEL_MAX = 220.0


class ChannelClassification(str, Enum):
    MISSING = "MISSING"
    MALFORMED = "MALFORMED"
    OUT_OF_PHYSICAL_STORAGE_RANGE = "OUT_OF_PHYSICAL_STORAGE_RANGE"
    OUT_OF_MODEL_RANGE = "OUT_OF_MODEL_RANGE"
    VALID_MODEL_INPUT = "VALID_MODEL_INPUT"


def classify_spo2(value: Any) -> ChannelClassification:
    return _classify(value, SPO2_STORAGE_MIN, SPO2_STORAGE_MAX, SPO2_MODEL_MIN, SPO2_MODEL_MAX)


def classify_heart_rate(value: Any) -> ChannelClassification:
    return _classify(value, HR_STORAGE_MIN, HR_STORAGE_MAX, HR_MODEL_MIN, HR_MODEL_MAX)


def _classify(
    value: Any,
    storage_min: float,
    storage_max: float,
    model_min: float,
    model_max: float,
) -> ChannelClassification:
    if value is None or value == "" or value == "-":
        return ChannelClassification.MISSING
    if isinstance(value, bool):
        return ChannelClassification.MALFORMED
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return ChannelClassification.MALFORMED
    if not math.isfinite(numeric):
        return ChannelClassification.MALFORMED
    if model_min <= numeric <= model_max:
        return ChannelClassification.VALID_MODEL_INPUT
    if storage_min <= numeric <= storage_max:
        return ChannelClassification.OUT_OF_MODEL_RANGE
    return ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE


def format_utc_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


@dataclass(frozen=True)
class TransportDiagnostics:
    """
    Optional link-layer metadata retained in the adapter/edge gateway only.
    Never transmitted inside Spring Boot IngestReadingItem.signalQuality (must remain null per D-07).
    """

    transport_protocol: str = "SIMULATED_PHYSICAL_REPLAY"
    sequence_number: Optional[int] = None
    rssi_dbm: Optional[int] = None
    battery_percent: Optional[int] = None
    retransmitted: bool = False


@dataclass(frozen=True)
class NormalizedSensorFrame:
    """Protocol-independent physical telemetry sample matching SOMNISENSE Phase 3A contract."""

    device_code: str
    measured_at: datetime
    reading_key: str
    spo2: Optional[float] = None
    heart_rate: Optional[float] = None
    session_code: Optional[str] = None
    source_type: str = "PHYSICAL"
    adapter_received_at: Optional[datetime] = None
    diagnostics: Optional[TransportDiagnostics] = None

    def to_ingestion_item(self) -> Dict[str, Any]:
        """Maps cleanly to backend IngestReadingItem DTO without inventing unsupported fields."""
        spo2_val = round(float(self.spo2), 2) if isinstance(self.spo2, (int, float)) and not isinstance(self.spo2, bool) and math.isfinite(self.spo2) else self.spo2
        hr_val = round(float(self.heart_rate), 2) if isinstance(self.heart_rate, (int, float)) and not isinstance(self.heart_rate, bool) and math.isfinite(self.heart_rate) else self.heart_rate
        return {
            "readingKey": self.reading_key,
            "measuredAt": format_utc_iso(self.measured_at),
            "spo2": spo2_val,
            "heartRate": hr_val,
            "signalQuality": None,  # Required null per decision D-07
        }

    def validate_for_contract(self) -> Tuple[bool, List[str]]:
        """Non-blocking pre-flight contract classification matching Backend + AI rules."""
        issues: List[str] = []
        if self.source_type != "PHYSICAL":
            issues.append("UNSUPPORTED_SOURCE_TYPE")
        if not self.device_code or len(self.device_code.strip()) > 50:
            issues.append("INVALID_DEVICE_CODE")
        if not READING_KEY_PATTERN.match(self.reading_key or ""):
            issues.append("INVALID_READING_KEY")
        s_class = classify_spo2(self.spo2)
        h_class = classify_heart_rate(self.heart_rate)
        if s_class in (ChannelClassification.MALFORMED, ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE):
            issues.append(f"SPO2:{s_class.value}")
        if h_class in (ChannelClassification.MALFORMED, ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE):
            issues.append(f"HR:{h_class.value}")
        return len(issues) == 0, issues


@dataclass
class AdapterTransmissionStats:
    generated_frames: int = 0
    sent_frames: int = 0
    accepted_readings: int = 0
    duplicate_readings: int = 0
    out_of_model_range_readings: int = 0
    rejected_readings: int = 0
    rejected_requests: int = 0
    http_retries: int = 0
    request_latencies_ms: List[float] = field(default_factory=list)
    last_received_at: Optional[str] = None
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False, compare=False)

    def add_generated(self, count: int) -> None:
        with self._lock:
            self.generated_frames += count

    def record_success(self, sent_count: int, resp: Dict[str, Any], latency_ms: float) -> None:
        with self._lock:
            self.sent_frames += sent_count
            self.accepted_readings += int(resp.get("accepted", 0))
            self.duplicate_readings += int(resp.get("duplicates", 0))
            self.out_of_model_range_readings += int(resp.get("outOfModelRange", 0))
            self.rejected_readings += len(resp.get("rejected", []))
            self.request_latencies_ms.append(latency_ms)
            if resp.get("receivedAt"):
                self.last_received_at = str(resp["receivedAt"])

    def record_failure(self, sent_count: int, latency_ms: float) -> None:
        with self._lock:
            self.sent_frames += sent_count
            self.rejected_requests += 1
            self.request_latencies_ms.append(latency_ms)

    def record_retry(self) -> None:
        with self._lock:
            self.http_retries += 1

    def to_dict(self) -> Dict[str, Any]:
        with self._lock:
            lats = sorted(self.request_latencies_ms)
            p50 = _percentile(lats, 50)
            p95 = _percentile(lats, 95)
            p99 = _percentile(lats, 99)
            return {
                "generatedFrames": self.generated_frames,
                "sentFrames": self.sent_frames,
                "acceptedReadings": self.accepted_readings,
                "duplicateReadings": self.duplicate_readings,
                "outOfModelRangeReadings": self.out_of_model_range_readings,
                "rejectedReadings": self.rejected_readings,
                "rejectedRequests": self.rejected_requests,
                "httpRetries": self.http_retries,
                "requestCount": len(lats),
                "latencyMsP50": round(p50, 3),
                "latencyMsP95": round(p95, 3),
                "latencyMsP99": round(p99, 3),
                "lastReceivedAt": self.last_received_at,
            }


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    idx = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return float(sorted_vals[lo])
    frac = idx - lo
    return float(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac)


class PhysicalSensorIngestionClient:
    """
    Bounded HTTP client for transmitting NormalizedSensorFrame batches exclusively through
    Spring Boot POST /api/v1/ingestion/readings. Never touches PostgreSQL directly and never sends
    simulation fencing parameters for PHYSICAL devices.
    """

    def __init__(
        self,
        backend_base_url: str,
        ingestion_api_key: str,
        timeout_seconds: float = 5.0,
        max_retries: int = 2,
    ) -> None:
        self.endpoint = f"{backend_base_url.rstrip('/')}/api/v1/ingestion/readings"
        self._api_key = ingestion_api_key
        self.timeout_seconds = float(timeout_seconds)
        self.max_retries = max(0, int(max_retries))

    def send_batch(
        self,
        device_code: str,
        frames: Iterable[NormalizedSensorFrame],
        session_code: Optional[str] = None,
        stats: Optional[AdapterTransmissionStats] = None,
    ) -> List[Dict[str, Any]]:
        frame_list = list(frames)
        if not frame_list:
            return []

        results: List[Dict[str, Any]] = []
        for start in range(0, len(frame_list), MAX_BATCH_SIZE):
            chunk = frame_list[start : start + MAX_BATCH_SIZE]
            payload: Dict[str, Any] = {
                "deviceCode": device_code.strip().upper(),
                "readings": [f.to_ingestion_item() for f in chunk],
            }
            if session_code:
                payload["sessionCode"] = session_code
            body_bytes = json.dumps(payload).encode("utf-8")
            results.append(self._post_with_retry(body_bytes, len(chunk), stats))
        return results

    def send_raw_payload(self, payload: Dict[str, Any], override_key: Optional[str] = None) -> Tuple[int, Dict[str, Any]]:
        """Security test helper returning (http_status, parsed_json_or_raw) without retries."""
        body_bytes = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(self.endpoint, data=body_bytes, method="POST")
        req.add_header("Content-Type", "application/json")
        key_to_use = self._api_key if override_key is None else override_key
        if key_to_use != "":
            req.add_header("X-Ingestion-Key", key_to_use)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw) if raw else {}
            except ValueError:
                parsed = {"raw": raw}
            return exc.code, parsed

    def _post_with_retry(
        self,
        body_bytes: bytes,
        chunk_len: int,
        stats: Optional[AdapterTransmissionStats],
    ) -> Dict[str, Any]:
        last_exc: Optional[Exception] = None
        for attempt in range(self.max_retries + 1):
            t0 = time.perf_counter()
            req = urllib.request.Request(self.endpoint, data=body_bytes, method="POST")
            req.add_header("Content-Type", "application/json")
            req.add_header("X-Ingestion-Key", self._api_key)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                    raw = resp.read().decode("utf-8")
                    elapsed_ms = (time.perf_counter() - t0) * 1000.0
                    parsed = json.loads(raw)
                    if stats is not None:
                        stats.record_success(chunk_len, parsed, elapsed_ms)
                    return parsed
            except urllib.error.HTTPError as exc:
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                if exc.code in (502, 503, 504) and attempt < self.max_retries:
                    if stats is not None:
                        stats.record_retry()
                    time.sleep(0.15 * (attempt + 1))
                    last_exc = exc
                    continue
                if stats is not None:
                    stats.record_failure(chunk_len, elapsed_ms)
                raw = exc.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"Ingestion HTTP {exc.code}: {raw}") from exc
            except (urllib.error.URLError, TimeoutError) as exc:
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                if attempt < self.max_retries:
                    if stats is not None:
                        stats.record_retry()
                    time.sleep(0.15 * (attempt + 1))
                    last_exc = exc
                    continue
                if stats is not None:
                    stats.record_failure(chunk_len, elapsed_ms)
                raise RuntimeError(f"Ingestion network error: {exc}") from exc
        raise RuntimeError(f"Ingestion retries exhausted: {last_exc}")
