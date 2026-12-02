package com.somnisense.backend.prediction.service;

import com.somnisense.backend.audit.service.AuditAction;
import com.somnisense.backend.audit.service.AuditService;
import com.somnisense.backend.common.exception.ApiException;
import com.somnisense.backend.common.exception.ErrorCode;
import com.somnisense.backend.common.exception.InvalidRequestException;
import com.somnisense.backend.common.exception.ResourceNotFoundException;
import com.somnisense.backend.common.response.PageResponse;
import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.prediction.dto.ReviewQueueItemResponse;
import com.somnisense.backend.prediction.dto.ReviewerInfo;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.entity.ReviewStatus;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.user.entity.User;
import com.somnisense.backend.user.repository.UserRepository;
import jakarta.persistence.EntityManager;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Staff review of model-flagged prediction windows.
 *
 * Rules:
 * - Only predictions with status NEEDS_REVIEW can be reviewed.
 * - A review records who and when (server-side) plus an optional note. It never changes the model's class,
 *   score, status or quality: those columns are not touched.
 * - Reviewing an already reviewed window is safe and returns the existing review (the first reviewer is kept).
 * - Every new review is audited (the audit details never contain the note).
 */
@Service
public class PredictionReviewService {

    private static final int MAX_NOTE_LENGTH = 1000;

    // Written with JDBC on purpose: the Prediction entity is immutable (append-only), and this statement
    // only ever fills the three review columns once.
    private static final String REVIEW_SQL = "UPDATE predictions SET reviewed_by = ?, reviewed_at = ?, review_note = ? "
            + "WHERE id = ? AND session_id = ? AND prediction_status = 'NEEDS_REVIEW' AND reviewed_at IS NULL";

    private static final String QUEUE_SELECT = """
            SELECT p.id AS prediction_id, p.session_id, s.session_code, s.status AS session_status,
                   pt.id AS patient_id, pt.patient_code, pt.full_name, pt.alias, d.device_type AS source_type,
                   p.model_version, p.window_start, p.window_end, p.predicted_class, p.confidence_score,
                   p.prediction_status, p.input_quality_status, p.processed_at,
                   p.reviewed_by, u.username AS reviewed_by_username, p.reviewed_at, p.review_note
            FROM predictions p
            JOIN monitoring_sessions s ON s.id = p.session_id
            JOIN patients pt ON pt.id = s.patient_id
            JOIN device_assignments da ON da.id = s.device_assignment_id
            JOIN devices d ON d.id = da.device_id
            LEFT JOIN users u ON u.id = p.reviewed_by
            WHERE p.prediction_status = 'NEEDS_REVIEW'
            """;
    private static final String QUEUE_COUNT = """
            SELECT count(*)
            FROM predictions p
            JOIN monitoring_sessions s ON s.id = p.session_id
            WHERE p.prediction_status = 'NEEDS_REVIEW'
            """;

    /** Which windows the review queue lists. */
    public enum QueueFilter {
        PENDING, REVIEWED, ALL
    }

    private final PredictionRepository predictionRepository;
    private final UserRepository userRepository;
    private final JdbcTemplate jdbcTemplate;
    private final EntityManager entityManager;
    private final AuditService auditService;

    public PredictionReviewService(PredictionRepository predictionRepository, UserRepository userRepository,
                                   JdbcTemplate jdbcTemplate, EntityManager entityManager,
                                   AuditService auditService) {
        this.predictionRepository = predictionRepository;
        this.userRepository = userRepository;
        this.jdbcTemplate = jdbcTemplate;
        this.entityManager = entityManager;
        this.auditService = auditService;
    }

    @Transactional
    public PredictionResponse review(UUID sessionId, UUID predictionId, String note, UUID actorId) {
        Prediction prediction = predictionRepository.findById(predictionId)
                .filter(p -> p.getSessionId().equals(sessionId))
                .orElseThrow(() -> new ResourceNotFoundException("Prediction", predictionId));
        if (prediction.getPredictionStatus() != PredictionStatus.NEEDS_REVIEW) {
            throw new ApiException(ErrorCode.PREDICTION_NOT_REVIEWABLE);
        }
        String cleanedNote = cleanNote(note);

        if (prediction.getReviewedAt() == null) {
            int updated = jdbcTemplate.update(REVIEW_SQL, actorId,
                    Timestamp.from(Instant.now().truncatedTo(ChronoUnit.MICROS)), cleanedNote, predictionId, sessionId);
            if (updated == 1) {
                auditService.record(actorId, AuditAction.PREDICTION_REVIEWED, "PREDICTION", predictionId,
                        Map.of("sessionId", sessionId.toString(), "hasNote", cleanedNote != null));
            }
            // Another reviewer may have won a race (updated == 0): either way, show what is stored now.
            entityManager.refresh(prediction);
        }
        return new PredictionResponse(prediction, usernames(List.of(prediction)));
    }

    /** Newest window first. Windows are filtered by windowEnd in [from, to). */
    @Transactional(readOnly = true)
    public PageResponse<ReviewQueueItemResponse> queue(QueueFilter filter, UUID patientId, Instant from, Instant to,
                                                       int page, int size) {
        if (from != null && to != null && !from.isBefore(to)) {
            throw new InvalidRequestException("from must be before to");
        }
        StringBuilder where = new StringBuilder();
        List<Object> args = new ArrayList<>();
        if (filter == QueueFilter.PENDING) {
            where.append(" AND p.reviewed_at IS NULL");
        } else if (filter == QueueFilter.REVIEWED) {
            where.append(" AND p.reviewed_at IS NOT NULL");
        }
        if (patientId != null) {
            where.append(" AND s.patient_id = ?");
            args.add(patientId);
        }
        if (from != null) {
            where.append(" AND p.window_end >= ?");
            args.add(Timestamp.from(from));
        }
        if (to != null) {
            where.append(" AND p.window_end < ?");
            args.add(Timestamp.from(to));
        }

        Long total = jdbcTemplate.queryForObject(QUEUE_COUNT + where, Long.class, args.toArray());
        long totalElements = total == null ? 0 : total;

        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(size);
        pageArgs.add((long) page * size);
        List<ReviewQueueItemResponse> content = jdbcTemplate.query(
                QUEUE_SELECT + where + " ORDER BY p.window_end DESC, p.processed_at DESC, p.id ASC LIMIT ? OFFSET ?",
                (rs, rowNum) -> {
                    UUID reviewedBy = rs.getObject("reviewed_by", UUID.class);
                    Timestamp reviewedAt = rs.getTimestamp("reviewed_at");
                    BigDecimal score = rs.getBigDecimal("confidence_score");
                    return new ReviewQueueItemResponse(
                            rs.getObject("prediction_id", UUID.class),
                            rs.getObject("session_id", UUID.class),
                            rs.getString("session_code"),
                            rs.getString("session_status"),
                            rs.getObject("patient_id", UUID.class),
                            rs.getString("patient_code"),
                            rs.getString("full_name"),
                            rs.getString("alias"),
                            rs.getString("source_type"),
                            rs.getString("model_version"),
                            rs.getTimestamp("window_start").toInstant(),
                            rs.getTimestamp("window_end").toInstant(),
                            rs.getString("predicted_class"),
                            score,
                            rs.getString("prediction_status"),
                            rs.getString("input_quality_status"),
                            rs.getTimestamp("processed_at").toInstant(),
                            (reviewedAt == null ? ReviewStatus.PENDING : ReviewStatus.REVIEWED).name(),
                            reviewedBy == null ? null : new ReviewerInfo(reviewedBy, rs.getString("reviewed_by_username")),
                            reviewedAt == null ? null : reviewedAt.toInstant(),
                            rs.getString("review_note"));
                },
                pageArgs.toArray());

        int totalPages = size == 0 ? 0 : (int) Math.ceil((double) totalElements / size);
        return new PageResponse<>(content, page, size, totalElements, totalPages);
    }

    /** Looks up the usernames of everyone who reviewed the given predictions (one query). */
    public Map<UUID, String> usernames(List<Prediction> predictions) {
        List<UUID> reviewerIds = predictions.stream()
                .map(Prediction::getReviewedBy)
                .filter(id -> id != null)
                .distinct()
                .toList();
        Map<UUID, String> names = new HashMap<>();
        if (!reviewerIds.isEmpty()) {
            for (User user : userRepository.findAllById(reviewerIds)) {
                names.put(user.getId(), user.getUsername());
            }
        }
        return names;
    }

    private static String cleanNote(String note) {
        if (note == null) {
            return null;
        }
        String trimmed = note.strip();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > MAX_NOTE_LENGTH) {
            throw new InvalidRequestException("note must be at most " + MAX_NOTE_LENGTH + " characters");
        }
        return trimmed;
    }
}
