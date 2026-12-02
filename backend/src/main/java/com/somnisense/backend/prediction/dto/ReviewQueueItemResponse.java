package com.somnisense.backend.prediction.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One row of the staff review queue: a model-flagged window with the patient and session it belongs to.
 * Only the facts needed to find and review the window are included (no contact or medical details).
 */
public record ReviewQueueItemResponse(
        UUID predictionId,
        UUID sessionId,
        String sessionCode,
        String sessionStatus,
        UUID patientId,
        String patientCode,
        String patientName,
        String patientAlias,
        String sourceType,
        String modelVersion,
        Instant windowStart,
        Instant windowEnd,
        String predictedClass,
        BigDecimal confidenceScore,
        String predictionStatus,
        String inputQualityStatus,
        Instant processedAt,
        String reviewStatus,
        ReviewerInfo reviewedBy,
        Instant reviewedAt,
        String reviewNote
) {
}
