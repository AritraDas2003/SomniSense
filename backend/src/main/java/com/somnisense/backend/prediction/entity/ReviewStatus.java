package com.somnisense.backend.prediction.entity;

/**
 * Staff review state of one prediction window. Separate from the model's own output.
 *
 * NOT_REQUIRED - the model did not flag the window (COMPLETED, REJECTED or ERROR).
 * PENDING      - flagged NEEDS_REVIEW and nobody has reviewed it yet.
 * REVIEWED     - flagged NEEDS_REVIEW and a staff member has marked it reviewed.
 */
public enum ReviewStatus {
    NOT_REQUIRED,
    PENDING,
    REVIEWED
}
