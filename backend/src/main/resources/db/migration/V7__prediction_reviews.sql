-- Stage 5 (staff review): who reviewed a model-flagged window, and when.
-- Additive migration only: V1-V6 remain strictly untouched.
--
-- The prediction itself (class, score, status, quality) is never changed by a review. These three columns are
-- written once, by the review endpoint only, and only for predictions whose status is NEEDS_REVIEW.

ALTER TABLE predictions
    ADD COLUMN reviewed_by uuid,
    ADD COLUMN reviewed_at timestamptz,
    ADD COLUMN review_note varchar(1000);

ALTER TABLE predictions
    ADD CONSTRAINT fk_predictions_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id);

-- A review always has both a reviewer and a time, or neither.
ALTER TABLE predictions
    ADD CONSTRAINT ck_predictions_review_pair CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL));

-- Only flagged windows can be reviewed.
ALTER TABLE predictions
    ADD CONSTRAINT ck_predictions_review_only_flagged CHECK (reviewed_at IS NULL OR prediction_status = 'NEEDS_REVIEW');

-- Review queue: pending (unreviewed) flagged windows, newest first.
CREATE INDEX ix_predictions_pending_review
    ON predictions (window_end DESC)
    WHERE prediction_status = 'NEEDS_REVIEW' AND reviewed_at IS NULL;

-- Review queue: already reviewed windows, newest review first.
CREATE INDEX ix_predictions_reviewed
    ON predictions (reviewed_at DESC)
    WHERE reviewed_at IS NOT NULL;

COMMENT ON COLUMN predictions.reviewed_by IS 'Staff user who marked this NEEDS_REVIEW window as reviewed';
COMMENT ON COLUMN predictions.reviewed_at IS 'When the window was marked reviewed (UTC)';
COMMENT ON COLUMN predictions.review_note IS 'Optional free-text note from the reviewer (max 1000 characters)';
