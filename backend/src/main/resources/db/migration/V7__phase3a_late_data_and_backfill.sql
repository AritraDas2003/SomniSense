-- Phase 3A: Sensor data contract, channel-wise aggregation & bounded late-data backfill support.
-- Strictly additive migration preserving V1..V6 schema invariants and ux_predictions_session_model_window.

ALTER TABLE predictions
    ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS backfill_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS initial_input_quality_status VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS initial_error_message TEXT NULL,
    ADD COLUMN IF NOT EXISTS last_backfilled_at TIMESTAMPTZ NULL;

ALTER TABLE predictions
    ADD CONSTRAINT chk_predictions_revision_positive CHECK (revision >= 1),
    ADD CONSTRAINT chk_predictions_backfill_count_non_negative CHECK (backfill_count >= 0),
    ADD CONSTRAINT chk_predictions_initial_quality_status
        CHECK (initial_input_quality_status IS NULL OR initial_input_quality_status IN ('VALID', 'DEGRADED', 'REJECTED'));

CREATE INDEX IF NOT EXISTS idx_predictions_session_status_window_end
    ON predictions (session_id, prediction_status, window_end DESC);

ALTER TABLE inference_window_jobs
    ADD COLUMN IF NOT EXISTS job_kind VARCHAR(20) NOT NULL DEFAULT 'RETRY';

ALTER TABLE inference_window_jobs
    ADD CONSTRAINT chk_inference_window_jobs_kind
        CHECK (job_kind IN ('RETRY', 'BACKFILL'));
