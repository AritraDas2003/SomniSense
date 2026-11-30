package com.somnisense.backend.prediction.repository;

import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Prediction persistence and session-scoped queries using V5 indexes.
 */
public interface PredictionRepository extends JpaRepository<Prediction, UUID> {

    /**
     * One page of a session's predictions whose windowEnd falls in [from, to).
     * Ordering is supplied by the Pageable so V5 index (session_id, window_end DESC) is used.
     */
    @Query("select p from Prediction p where p.sessionId = :sessionId "
            + "and p.windowEnd >= :from and p.windowEnd < :to")
    Page<Prediction> findWindow(@Param("sessionId") UUID sessionId,
                                @Param("from") Instant from,
                                @Param("to") Instant to,
                                Pageable pageable);

    /** Deterministic newest prediction for the given session. */
    Optional<Prediction> findFirstBySessionIdOrderByWindowEndDescProcessedAtDescIdDesc(UUID sessionId);

    /** Looks up a prediction matching the V5 unique constraint. */
    Optional<Prediction> findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
            UUID sessionId, String modelVersion, Instant windowStart, Instant windowEnd);

    /** Returns the furthest evaluated windowEnd for this session and model version. */
    @Query("select max(p.windowEnd) from Prediction p "
            + "where p.sessionId = :sessionId and p.modelVersion = :modelVersion")
    Optional<Instant> findMaxWindowEnd(@Param("sessionId") UUID sessionId,
                                       @Param("modelVersion") String modelVersion);

    /**
     * Newest prediction per session for the configured model version in one PostgreSQL query.
     * Matches deterministic ordering: (window_end DESC, processed_at DESC, id DESC).
     */
    @Query(value = "select distinct on (session_id) * from predictions "
            + "where session_id in (:sessionIds) and model_version = :modelVersion "
            + "order by session_id, window_end desc, processed_at desc, id desc",
            nativeQuery = true)
    List<Prediction> findLatestPerSession(@Param("sessionIds") Collection<UUID> sessionIds,
                                          @Param("modelVersion") String modelVersion);

    @Query("select p from Prediction p where p.sessionId = :sessionId "
            + "and p.modelVersion = :modelVersion "
            + "and p.predictionStatus = com.somnisense.backend.prediction.entity.PredictionStatus.REJECTED "
            + "and p.backfillCount < :maxBackfillReevaluations "
            + "and p.windowEnd > :minMeasuredAt "
            + "and p.windowStart <= :maxMeasuredAt "
            + "and p.windowEnd >= :oldestAllowedWindowEnd "
            + "order by p.windowEnd asc")
    List<Prediction> findRejectedOverlappingForBackfill(
            @Param("sessionId") UUID sessionId,
            @Param("modelVersion") String modelVersion,
            @Param("minMeasuredAt") Instant minMeasuredAt,
            @Param("maxMeasuredAt") Instant maxMeasuredAt,
            @Param("oldestAllowedWindowEnd") Instant oldestAllowedWindowEnd,
            @Param("maxBackfillReevaluations") int maxBackfillReevaluations);

    @Query("select p from Prediction p where p.sessionId = :sessionId "
            + "and p.modelVersion = :modelVersion "
            + "and p.windowEnd > :minMeasuredAt "
            + "and p.windowStart <= :maxMeasuredAt "
            + "order by p.windowEnd asc")
    List<Prediction> findOverlappingForBackfillInspection(
            @Param("sessionId") UUID sessionId,
            @Param("modelVersion") String modelVersion,
            @Param("minMeasuredAt") Instant minMeasuredAt,
            @Param("maxMeasuredAt") Instant maxMeasuredAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "update predictions set "
            + "predicted_class = cast(:predictedClass as varchar), "
            + "confidence_score = cast(:confidenceScore as numeric), "
            + "prediction_status = cast(:predictionStatus as varchar), "
            + "input_quality_status = cast(:inputQualityStatus as varchar), "
            + "processed_at = :processedAt, "
            + "processing_time_ms = cast(:processingTimeMs as integer), "
            + "error_message = cast(:errorMessage as text), "
            + "quality_engine_version = cast(:qualityEngineVersion as varchar), "
            + "quality_overall_status = cast(:qualityOverallStatus as varchar), "
            + "spo2_channel_quality = cast(:spo2ChannelQuality as varchar), "
            + "hr_channel_quality = cast(:hrChannelQuality as varchar), "
            + "quality_reason_codes = cast(:qualityReasonCodes as text), "
            + "quality_summary = cast(:qualitySummary as text), "
            + "revision = revision + 1, "
            + "backfill_count = backfill_count + 1, "
            + "initial_input_quality_status = coalesce(initial_input_quality_status, cast(:previousQualityStatus as varchar)), "
            + "initial_error_message = coalesce(initial_error_message, cast(:previousErrorMessage as text)), "
            + "last_backfilled_at = :backfilledAt "
            + "where id = :predictionId "
            + "and prediction_status = 'REJECTED' "
            + "and backfill_count < :maxBackfillReevaluations",
            nativeQuery = true)
    int applyBoundedBackfillUpdate(
            @Param("predictionId") UUID predictionId,
            @Param("predictedClass") String predictedClass,
            @Param("confidenceScore") BigDecimal confidenceScore,
            @Param("predictionStatus") String predictionStatus,
            @Param("inputQualityStatus") String inputQualityStatus,
            @Param("processedAt") Instant processedAt,
            @Param("processingTimeMs") Integer processingTimeMs,
            @Param("errorMessage") String errorMessage,
            @Param("qualityEngineVersion") String qualityEngineVersion,
            @Param("qualityOverallStatus") String qualityOverallStatus,
            @Param("spo2ChannelQuality") String spo2ChannelQuality,
            @Param("hrChannelQuality") String hrChannelQuality,
            @Param("qualityReasonCodes") String qualityReasonCodes,
            @Param("qualitySummary") String qualitySummary,
            @Param("previousQualityStatus") String previousQualityStatus,
            @Param("previousErrorMessage") String previousErrorMessage,
            @Param("backfilledAt") Instant backfilledAt,
            @Param("maxBackfillReevaluations") int maxBackfillReevaluations);
}
