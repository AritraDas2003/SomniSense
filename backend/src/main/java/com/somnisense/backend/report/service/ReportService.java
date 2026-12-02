package com.somnisense.backend.report.service;

import com.somnisense.backend.audit.service.AuditAction;
import com.somnisense.backend.audit.service.AuditService;
import com.somnisense.backend.common.exception.ResourceNotFoundException;
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.PredictionReviewService;
import com.somnisense.backend.report.dto.SessionReportResponse;
import com.somnisense.backend.report.dto.SessionReportResponse.DeviceInfo;
import com.somnisense.backend.report.dto.SessionReportResponse.PatientInfo;
import com.somnisense.backend.report.dto.SessionReportResponse.PredictionSummary;
import com.somnisense.backend.report.dto.SessionReportResponse.ReadingBucket;
import com.somnisense.backend.report.dto.SessionReportResponse.ReadingSummary;
import com.somnisense.backend.report.dto.SessionReportResponse.SimulationInfo;
import com.somnisense.backend.report.dto.SessionReportResponse.Stats;
import com.somnisense.backend.session.dto.SessionResponse;
import com.somnisense.backend.session.service.SessionService;
import com.somnisense.backend.simulation.entity.SimulationRun;
import com.somnisense.backend.simulation.repository.SimulationRunRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Builds the complete session report from stored data. Generating a report is audited.
 */
@Service
public class ReportService {

    static final String DISCLAIMER = "Model output only. This is not a diagnosis. Prediction windows overlap, so the "
            + "counts are windows, not events, and no clinical index such as AHI or ODI is calculated. "
            + "Educational prototype; not a medical device.";

    /** About a week of one-minute buckets; longer sessions are marked as truncated. */
    private static final int MAX_BUCKETS = 10_000;
    private static final int MAX_WINDOWS = 20_000;

    private final SessionService sessionService;
    private final PatientRepository patientRepository;
    private final DeviceRepository deviceRepository;
    private final SimulationRunRepository simulationRunRepository;
    private final PredictionRepository predictionRepository;
    private final PredictionReviewService reviewService;
    private final JdbcTemplate jdbcTemplate;
    private final AuditService auditService;

    public ReportService(SessionService sessionService, PatientRepository patientRepository,
                         DeviceRepository deviceRepository, SimulationRunRepository simulationRunRepository,
                         PredictionRepository predictionRepository, PredictionReviewService reviewService,
                         JdbcTemplate jdbcTemplate, AuditService auditService) {
        this.sessionService = sessionService;
        this.patientRepository = patientRepository;
        this.deviceRepository = deviceRepository;
        this.simulationRunRepository = simulationRunRepository;
        this.predictionRepository = predictionRepository;
        this.reviewService = reviewService;
        this.jdbcTemplate = jdbcTemplate;
        this.auditService = auditService;
    }

    @Transactional
    public SessionReportResponse generate(UUID sessionId, UUID actorId) {
        SessionResponse session = sessionService.get(sessionId);
        Patient patient = patientRepository.findById(session.getPatientId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient", session.getPatientId()));
        Device device = deviceRepository.findById(session.getDeviceId())
                .orElseThrow(() -> new ResourceNotFoundException("Device", session.getDeviceId()));
        SimulationInfo simulation = simulationRunRepository.findBySessionId(sessionId).map(ReportService::toInfo).orElse(null);

        List<ReadingBucket> buckets = readingSeries(sessionId);
        boolean bucketsTruncated = buckets.size() > MAX_BUCKETS;
        if (bucketsTruncated) {
            buckets = buckets.subList(0, MAX_BUCKETS);
        }

        var found = predictionRepository.findWindow(sessionId, Instant.EPOCH, Instant.parse("9999-01-01T00:00:00Z"),
                PageRequest.of(0, MAX_WINDOWS, Sort.by(Sort.Direction.ASC, "windowEnd")
                        .and(Sort.by(Sort.Direction.ASC, "processedAt")).and(Sort.by(Sort.Direction.ASC, "id"))));
        List<Prediction> windows = found.getContent();
        Map<UUID, String> reviewers = reviewService.usernames(windows);
        List<PredictionResponse> predictions = windows.stream().map(p -> new PredictionResponse(p, reviewers)).toList();

        auditService.record(actorId, AuditAction.SESSION_REPORT_GENERATED, "SESSION", sessionId, null);

        return new SessionReportResponse(
                Instant.now(), DISCLAIMER, session,
                new PatientInfo(patient.getId(), patient.getPatientCode(), patient.getFullName(), patient.getAlias(),
                        patient.getSourceType().name()),
                new DeviceInfo(device.getId(), device.getDeviceCode(), device.getDeviceType().name(), device.getModelName()),
                simulation,
                readingSummary(sessionId),
                buckets, bucketsTruncated,
                predictionSummary(sessionId),
                predictions, found.getTotalElements() > MAX_WINDOWS);
    }

    private ReadingSummary readingSummary(UUID sessionId) {
        return jdbcTemplate.queryForObject("""
                SELECT count(*) AS total, count(spo2) AS spo2_n, count(heart_rate) AS hr_n,
                       min(measured_at) AS first_at, max(measured_at) AS last_at,
                       min(spo2) AS spo2_min, max(spo2) AS spo2_max, avg(spo2) AS spo2_avg,
                       min(heart_rate) AS hr_min, max(heart_rate) AS hr_max, avg(heart_rate) AS hr_avg
                FROM sensor_readings WHERE session_id = ?
                """, (rs, rowNum) -> new ReadingSummary(
                rs.getLong("total"), rs.getLong("spo2_n"), rs.getLong("hr_n"),
                instant(rs.getTimestamp("first_at")), instant(rs.getTimestamp("last_at")),
                stats(rs.getLong("spo2_n"), rs.getBigDecimal("spo2_min"), rs.getBigDecimal("spo2_max"), rs.getBigDecimal("spo2_avg")),
                stats(rs.getLong("hr_n"), rs.getBigDecimal("hr_min"), rs.getBigDecimal("hr_max"), rs.getBigDecimal("hr_avg"))),
                sessionId);
    }

    private List<ReadingBucket> readingSeries(UUID sessionId) {
        return jdbcTemplate.query("""
                SELECT date_trunc('minute', measured_at) AS minute, count(*) AS n,
                       count(spo2) AS spo2_n, avg(spo2) AS spo2_avg, min(spo2) AS spo2_min, max(spo2) AS spo2_max,
                       count(heart_rate) AS hr_n, avg(heart_rate) AS hr_avg, min(heart_rate) AS hr_min, max(heart_rate) AS hr_max
                FROM sensor_readings WHERE session_id = ?
                GROUP BY 1 ORDER BY 1 LIMIT ?
                """, (rs, rowNum) -> new ReadingBucket(
                rs.getTimestamp("minute").toInstant(), rs.getLong("n"),
                rs.getLong("spo2_n"), round(rs.getBigDecimal("spo2_avg")), rs.getBigDecimal("spo2_min"), rs.getBigDecimal("spo2_max"),
                rs.getLong("hr_n"), round(rs.getBigDecimal("hr_avg")), rs.getBigDecimal("hr_min"), rs.getBigDecimal("hr_max")),
                sessionId, MAX_BUCKETS + 1);
    }

    private PredictionSummary predictionSummary(UUID sessionId) {
        Map<String, Long> byStatus = new LinkedHashMap<>();
        Map<String, Long> byClass = new LinkedHashMap<>();
        long[] review = new long[3]; // total, pending, reviewed
        Instant[] range = new Instant[2];
        List<String> versions = new ArrayList<>();

        jdbcTemplate.query("""
                SELECT prediction_status, predicted_class, model_version, count(*) AS n,
                       count(*) FILTER (WHERE prediction_status = 'NEEDS_REVIEW' AND reviewed_at IS NULL) AS pending,
                       count(*) FILTER (WHERE reviewed_at IS NOT NULL) AS reviewed,
                       min(window_start) AS first_start, max(window_end) AS last_end
                FROM predictions WHERE session_id = ?
                GROUP BY prediction_status, predicted_class, model_version
                ORDER BY prediction_status, predicted_class NULLS LAST, model_version
                """, rs -> {
            long n = rs.getLong("n");
            byStatus.merge(rs.getString("prediction_status"), n, Long::sum);
            String cls = rs.getString("predicted_class");
            if (cls != null) {
                byClass.merge(cls, n, Long::sum);
            }
            String version = rs.getString("model_version");
            if (!versions.contains(version)) {
                versions.add(version);
            }
            review[0] += n;
            review[1] += rs.getLong("pending");
            review[2] += rs.getLong("reviewed");
            Instant start = instant(rs.getTimestamp("first_start"));
            Instant end = instant(rs.getTimestamp("last_end"));
            if (range[0] == null || start.isBefore(range[0])) {
                range[0] = start;
            }
            if (range[1] == null || end.isAfter(range[1])) {
                range[1] = end;
            }
        }, sessionId);
        return new PredictionSummary(review[0], byStatus, byClass, review[1], review[2], versions, range[0], range[1]);
    }

    private static SimulationInfo toInfo(SimulationRun run) {
        return new SimulationInfo(run.getScenarioId(), run.getSeed(), run.getCadenceHz(), run.getPlaybackSpeed(),
                run.getQualityPreset(), run.getStatus().name());
    }

    private static Stats stats(long count, BigDecimal min, BigDecimal max, BigDecimal avg) {
        return count == 0 ? null : new Stats(min, max, round(avg));
    }

    private static BigDecimal round(BigDecimal value) {
        return value == null ? null : value.setScale(2, RoundingMode.HALF_UP);
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
