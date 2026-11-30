package com.somnisense.backend.ingestion.service;

import com.somnisense.backend.ai.config.AiProperties;
import com.somnisense.backend.assignment.entity.DeviceAssignment;
import com.somnisense.backend.assignment.repository.DeviceAssignmentRepository;
import com.somnisense.backend.common.domain.SensorDataContract;
import com.somnisense.backend.common.domain.SourceType;
import com.somnisense.backend.common.exception.ApiException;
import com.somnisense.backend.common.exception.ErrorCode;
import com.somnisense.backend.common.exception.ResourceNotFoundException;
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.ingestion.dto.IngestReadingItem;
import com.somnisense.backend.ingestion.dto.IngestReadingsRequest;
import com.somnisense.backend.ingestion.dto.IngestionResult;
import com.somnisense.backend.ingestion.dto.IngestionResult.RejectReason;
import com.somnisense.backend.prediction.service.InferenceJobService;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.entity.SessionStatus;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import com.somnisense.backend.simulation.config.SimulationProperties;
import com.somnisense.backend.simulation.entity.SimulationRun;
import com.somnisense.backend.simulation.entity.SimulationStatus;
import com.somnisense.backend.simulation.repository.SimulationRunRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Stores readings sent by the simulator / trusted gateway (Stage 9, decisions 2026-11-21).
 *
 * Routing: the sender names a DEVICE. The backend finds the device's active assignment and that assignment's
 * ACTIVE monitoring session. No active session -> 409 NO_ACTIVE_SESSION (nothing stored). The sender can never
 * choose the patient or session itself; an optional sessionCode is only CHECKED.
 *
 * Per-reading rules (a broken rule rejects only that reading - partial acceptance):
 * - readingKey required, 1-100 chars of A-Z a-z 0-9 . _ : -   (unique per device -> retries are safe)
 * - measuredAt required; at most clock-skew (10 s) in the future; not before session start minus clock-skew
 * - spo2 null or 40-100; heartRate null or 20-250 (software input guards, NOT clinical limits). Values outside
 *   are rejected, never clamped. Values are rounded to 2 decimals (the column precision).
 * - signalQuality must be null for now (its meaning is undefined - decision D-07)
 * - null values stay NULL (missing data is never turned into 0)
 *
 * Duplicates: INSERT ... ON CONFLICT DO NOTHING on the V4 unique index (device_id, reading_key). The database
 * decides atomically, so even two simultaneous retries of the same batch store each reading exactly once.
 *
 * Ingestion is high-volume, so it is not written to audit_logs (that would flood the table); counts are logged.
 */
@Service
public class IngestionService {

    private static final Logger log = LoggerFactory.getLogger(IngestionService.class);
    private static final Pattern READING_KEY = Pattern.compile("^[A-Za-z0-9._:-]{1,100}$");

    static final BigDecimal SPO2_MIN = SensorDataContract.SPO2_STORAGE_MIN;
    static final BigDecimal SPO2_MAX = SensorDataContract.SPO2_STORAGE_MAX;
    static final BigDecimal HR_MIN = SensorDataContract.HR_STORAGE_MIN;
    static final BigDecimal HR_MAX = SensorDataContract.HR_STORAGE_MAX;

    private static final String INSERT_SQL = "insert into sensor_readings "
            + "(id, session_id, device_id, reading_key, spo2, heart_rate, signal_quality, measured_at, received_at) "
            + "values (?, ?, ?, ?, ?, ?, ?, ?, ?) "
            + "on conflict (device_id, reading_key) where reading_key is not null do nothing";
    private static final String LOOKAHEAD_STEPS_SQL = "select reading_key from sensor_readings "
            + "where device_id = ? and session_id = ? and reading_key like ? and reading_key >= ? "
            + "order by reading_key asc limit 600";

    private final DeviceRepository deviceRepository;
    private final DeviceAssignmentRepository assignmentRepository;
    private final MonitoringSessionRepository sessionRepository;
    private final SimulationRunRepository simulationRunRepository;
    private final JdbcTemplate jdbcTemplate;
    private final Duration clockSkew;
    private final Duration leaseDuration;
    private final InferenceJobService inferenceJobService;
    private final String modelVersion;

    public IngestionService(DeviceRepository deviceRepository, DeviceAssignmentRepository assignmentRepository,
                            MonitoringSessionRepository sessionRepository, SimulationRunRepository simulationRunRepository,
                            JdbcTemplate jdbcTemplate,
                            @Value("${somnisense.ingestion.clock-skew:10s}") Duration clockSkew,
                            SimulationProperties simulationProperties) {
        this(deviceRepository, assignmentRepository, sessionRepository, simulationRunRepository,
                jdbcTemplate, clockSkew, simulationProperties, null, null);
    }

    @Autowired
    public IngestionService(DeviceRepository deviceRepository, DeviceAssignmentRepository assignmentRepository,
                            MonitoringSessionRepository sessionRepository, SimulationRunRepository simulationRunRepository,
                            JdbcTemplate jdbcTemplate,
                            @Value("${somnisense.ingestion.clock-skew:10s}") Duration clockSkew,
                            SimulationProperties simulationProperties,
                            InferenceJobService inferenceJobService,
                            AiProperties aiProperties) {
        this.deviceRepository = deviceRepository;
        this.assignmentRepository = assignmentRepository;
        this.sessionRepository = sessionRepository;
        this.simulationRunRepository = simulationRunRepository;
        this.jdbcTemplate = jdbcTemplate;
        this.clockSkew = clockSkew;
        this.leaseDuration = simulationProperties.getLeaseDuration();
        this.inferenceJobService = inferenceJobService;
        this.modelVersion = aiProperties != null ? aiProperties.getModelVersion() : null;
    }

    @Transactional
    public IngestionResult ingest(IngestReadingsRequest request) {
        // 1. Route: device -> active assignment -> ACTIVE session
        String deviceCode = request.getDeviceCode().trim().toUpperCase(Locale.ROOT);
        Device device = deviceRepository.findByDeviceCode(deviceCode)
                .orElseThrow(() -> new ResourceNotFoundException("Device", deviceCode));
        if (!device.isActive()) {
            throw new ApiException(ErrorCode.DEVICE_NOT_AVAILABLE, "Device " + deviceCode + " is inactive");
        }
        DeviceAssignment assignment = assignmentRepository.findByDeviceIdAndReleasedAtIsNull(device.getId())
                .orElseThrow(() -> new ApiException(ErrorCode.NO_ACTIVE_SESSION));
        MonitoringSession session = sessionRepository.findByPatientIdAndStatus(assignment.getPatientId(), SessionStatus.ACTIVE)
                .filter(s -> s.getDeviceAssignmentId().equals(assignment.getId()))
                .orElseThrow(() -> new ApiException(ErrorCode.NO_ACTIVE_SESSION));
        if (request.getSessionCode() != null && !request.getSessionCode().isBlank()
                && !request.getSessionCode().trim().equalsIgnoreCase(session.getSessionCode())) {
            throw new ApiException(ErrorCode.SESSION_MISMATCH);
        }

        // 1b. Atomic simulator fencing & lease check (SELECT ... FOR UPDATE before server clock check)
        SimulationRun activeSimulationRun = null;
        Instant receivedAt;
        if (device.getDeviceType() == SourceType.SIMULATED) {
            SimulationRun run = simulationRunRepository.findBySessionIdForUpdate(session.getId()).orElse(null);
            receivedAt = Instant.now();
            if (run != null) {
                if (request.getSimulationRunId() == null || request.getWorkerGeneration() == null) {
                    throw new ApiException(ErrorCode.SIMULATION_FENCING_REQUIRED);
                }
                if (!request.getSimulationRunId().equals(run.getId())) {
                    throw new ApiException(ErrorCode.SIMULATION_MISMATCH);
                }
                if (run.getStatus() != SimulationStatus.RUNNING) {
                    throw new ApiException(ErrorCode.SIMULATION_NOT_RUNNING);
                }
                if (request.getWorkerGeneration().longValue() != run.getWorkerGeneration()) {
                    throw new ApiException(ErrorCode.STALE_WORKER_GENERATION);
                }
                if (run.getLeaseExpiresAt() == null || !run.getLeaseExpiresAt().isAfter(receivedAt)) {
                    throw new ApiException(ErrorCode.SIMULATION_LEASE_EXPIRED);
                }
                activeSimulationRun = run;
            } else if (request.getSimulationRunId() != null || request.getWorkerGeneration() != null) {
                throw new ApiException(ErrorCode.SIMULATION_MISMATCH);
            }
        } else {
            if (request.getSimulationRunId() != null || request.getWorkerGeneration() != null) {
                throw new ApiException(ErrorCode.SIMULATION_DEVICE_NOT_SIMULATED);
            }
            receivedAt = Instant.now();
        }

        // 2. Validate each reading
        List<IngestionResult.Rejected> rejected = new ArrayList<>();
        List<Object[]> rows = new ArrayList<>();
        List<Long> rowSteps = new ArrayList<>();
        List<Instant> rowMeasuredAts = new ArrayList<>();
        List<Boolean> rowOutOfModelFlags = new ArrayList<>();
        Set<String> keysInBatch = new HashSet<>();
        int duplicates = 0;
        Instant latestAllowed = receivedAt.plus(clockSkew);
        Instant earliestAllowed = session.getStartedAt().minus(clockSkew);
        OffsetDateTime receivedAtUtc = OffsetDateTime.ofInstant(receivedAt, ZoneOffset.UTC);

        List<IngestReadingItem> items = request.getReadings();
        for (int i = 0; i < items.size(); i++) {
            IngestReadingItem r = items.get(i);
            if (r == null) {
                rejected.add(new IngestionResult.Rejected(i, null, RejectReason.READING_MISSING, "reading is null"));
                continue;
            }
            String key = r.getReadingKey() == null ? null : r.getReadingKey().trim();
            IngestionResult.Rejected problem = check(i, key, r, latestAllowed, earliestAllowed);
            if (problem != null) {
                rejected.add(problem);
                continue;
            }
            if (!keysInBatch.add(key)) {
                duplicates++;   // same key twice in one batch: keep the first
                continue;
            }
            BigDecimal roundedSpo2 = round(r.getSpo2());
            BigDecimal roundedHr = round(r.getHeartRate());
            rows.add(new Object[]{UUID.randomUUID(), session.getId(), device.getId(), key,
                    roundedSpo2, roundedHr, null,
                    OffsetDateTime.ofInstant(r.getMeasuredAt(), ZoneOffset.UTC), receivedAtUtc});
            rowSteps.add(activeSimulationRun != null ? parseSimulationStep(key, deviceCode, session.getSessionCode()) : null);
            rowMeasuredAts.add(r.getMeasuredAt());
            rowOutOfModelFlags.add(SensorDataContract.isAnyChannelOutOfModelRange(roundedSpo2, roundedHr));
        }

        // 3. Insert; rows whose key already exists for this device are skipped by the database (count = 0)
        int accepted = 0;
        int outOfModelRange = 0;
        Instant minAcceptedMeasuredAt = null;
        Instant maxAcceptedMeasuredAt = null;
        Set<Long> newlyInsertedSteps = new HashSet<>();
        if (!rows.isEmpty()) {
            int[] counts = jdbcTemplate.batchUpdate(INSERT_SQL, rows);
            for (int idx = 0; idx < counts.length; idx++) {
                if (counts[idx] > 0) {
                    accepted++;
                    if (Boolean.TRUE.equals(rowOutOfModelFlags.get(idx))) {
                        outOfModelRange++;
                    }
                    Instant mAt = rowMeasuredAts.get(idx);
                    if (minAcceptedMeasuredAt == null || mAt.isBefore(minAcceptedMeasuredAt)) {
                        minAcceptedMeasuredAt = mAt;
                    }
                    if (maxAcceptedMeasuredAt == null || mAt.isAfter(maxAcceptedMeasuredAt)) {
                        maxAcceptedMeasuredAt = mAt;
                    }
                    Long step = rowSteps.get(idx);
                    if (step != null) {
                        newlyInsertedSteps.add(step);
                    }
                } else {
                    duplicates++;
                }
            }
        }

        // 3b. Advance contiguous last_step only from verified persisted readings and renew lease
        if (activeSimulationRun != null) {
            long nextStep = activeSimulationRun.getLastStep() + 1L;
            while (newlyInsertedSteps.contains(nextStep)) {
                nextStep++;
            }
            if (nextStep > activeSimulationRun.getLastStep() + 1L || duplicates > 0) {
                String prefix = deviceCode + "-" + session.getSessionCode() + "-";
                String minKey = String.format(Locale.ROOT, "%s%08d", prefix, nextStep);
                List<String> existingKeys = jdbcTemplate.queryForList(
                        LOOKAHEAD_STEPS_SQL,
                        String.class,
                        device.getId(),
                        session.getId(),
                        prefix + "%",
                        minKey
                );
                Set<Long> persistedSteps = new HashSet<>(newlyInsertedSteps);
                for (String existingKey : existingKeys) {
                    Long existingStep = parseSimulationStep(existingKey, deviceCode, session.getSessionCode());
                    if (existingStep != null) {
                        persistedSteps.add(existingStep);
                    }
                }
                while (persistedSteps.contains(nextStep)) {
                    nextStep++;
                }
            }
            long newLastStep = nextStep - 1L;
            activeSimulationRun.renewLeaseAndAdvanceStep(
                    newLastStep,
                    request.getWorkerInstanceId(),
                    receivedAt.plus(leaseDuration),
                    receivedAt
            );
            simulationRunRepository.save(activeSimulationRun);
        }

        // 4. Data is arriving: move last_seen_at forward (drives CONNECTED/STALE/DISCONNECTED)
        if (accepted + duplicates > 0) {
            deviceRepository.markSeen(device.getId(), receivedAt);
        }
        // 4b. Schedule bounded one-shot backfill AFTER commit for PHYSICAL devices so concurrent
        //     commits are visible in commit order and backfill scheduling never rolls back valid readings.
        if (accepted > 0 && device.getDeviceType() == SourceType.PHYSICAL
                && inferenceJobService != null && modelVersion != null) {
            scheduleBackfillAfterCommit(
                    session.getId(),
                    modelVersion,
                    minAcceptedMeasuredAt,
                    maxAcceptedMeasuredAt,
                    receivedAt
            );
        }
        log.debug("Ingested batch for device {} session {}: accepted={}, duplicates={}, outOfModelRange={}, rejected={}",
                deviceCode, session.getSessionCode(), accepted, duplicates, outOfModelRange, rejected.size());
        return new IngestionResult(deviceCode, session.getId(), session.getSessionCode(), receivedAt,
                accepted, duplicates, outOfModelRange, rejected);
    }

    private void scheduleBackfillAfterCommit(UUID sessionId, String modelVersion,
                                             Instant minMeasuredAt, Instant maxMeasuredAt, Instant receivedAt) {
        Runnable trigger = () -> {
            try {
                inferenceJobService.scheduleBackfillIfEligible(
                        sessionId, modelVersion, minMeasuredAt, maxMeasuredAt, receivedAt);
            } catch (RuntimeException ex) {
                log.warn("Post-commit backfill readiness check failed for session {} [{}, {}): {}",
                        sessionId, minMeasuredAt, maxMeasuredAt, ex.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status == TransactionSynchronization.STATUS_COMMITTED) {
                        trigger.run();
                    }
                }
            });
        } else {
            trigger.run();
        }
    }

    private static Long parseSimulationStep(String key, String deviceCode, String sessionCode) {
        String expectedPrefix = (deviceCode + "-" + sessionCode + "-").toUpperCase(Locale.ROOT);
        if (!key.toUpperCase(Locale.ROOT).startsWith(expectedPrefix)) {
            return null;
        }
        String suffix = key.substring(expectedPrefix.length());
        if (suffix.isEmpty() || suffix.length() > 15) {
            return null;
        }
        for (int i = 0; i < suffix.length(); i++) {
            char c = suffix.charAt(i);
            if (c < '0' || c > '9') {
                return null;
            }
        }
        long step = Long.parseLong(suffix);
        return step >= 1L ? step : null;
    }

    /** Returns null if the reading is valid, otherwise the reason it is rejected. */
    private static IngestionResult.Rejected check(int i, String key, IngestReadingItem r, Instant latestAllowed,
                                                  Instant earliestAllowed) {
        if (key == null || !READING_KEY.matcher(key).matches()) {
            return new IngestionResult.Rejected(i, key, RejectReason.INVALID_READING_KEY,
                    "readingKey is required: 1-100 characters of A-Z a-z 0-9 . _ : -");
        }
        if (r.getMeasuredAt() == null) {
            return new IngestionResult.Rejected(i, key, RejectReason.MISSING_MEASURED_AT, "measuredAt is required");
        }
        if (r.getMeasuredAt().isAfter(latestAllowed)) {
            return new IngestionResult.Rejected(i, key, RejectReason.MEASURED_AT_IN_FUTURE,
                    "measuredAt is in the future (check the device clock)");
        }
        if (r.getMeasuredAt().isBefore(earliestAllowed)) {
            return new IngestionResult.Rejected(i, key, RejectReason.MEASURED_AT_BEFORE_SESSION,
                    "measuredAt is before the monitoring session started");
        }
        if (outside(r.getSpo2(), SPO2_MIN, SPO2_MAX)) {
            return new IngestionResult.Rejected(i, key, RejectReason.SPO2_OUT_OF_RANGE, "spo2 must be between 40 and 100");
        }
        if (outside(r.getHeartRate(), HR_MIN, HR_MAX)) {
            return new IngestionResult.Rejected(i, key, RejectReason.HEART_RATE_OUT_OF_RANGE,
                    "heartRate must be between 20 and 250");
        }
        if (r.getSignalQuality() != null) {
            return new IngestionResult.Rejected(i, key, RejectReason.SIGNAL_QUALITY_NOT_SUPPORTED,
                    "signalQuality must be null until its meaning is defined (D-07)");
        }
        return null;
    }

    private static boolean outside(BigDecimal value, BigDecimal min, BigDecimal max) {
        return value != null && (value.compareTo(min) < 0 || value.compareTo(max) > 0);
    }

    private static BigDecimal round(BigDecimal value) {
        return value == null ? null : value.setScale(2, RoundingMode.HALF_UP);
    }
}
