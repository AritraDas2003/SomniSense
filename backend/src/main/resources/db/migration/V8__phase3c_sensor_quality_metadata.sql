-- Phase 3C: Additive nullable sensor-quality metadata persistence on predictions.
-- Historical V1-V7 rows retain NULL values (never fabricated).

ALTER TABLE predictions
    ADD COLUMN IF NOT EXISTS quality_engine_version VARCHAR(40) NULL,
    ADD COLUMN IF NOT EXISTS quality_overall_status VARCHAR(40) NULL,
    ADD COLUMN IF NOT EXISTS spo2_channel_quality VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS hr_channel_quality VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS quality_reason_codes TEXT NULL,
    ADD COLUMN IF NOT EXISTS quality_summary TEXT NULL;

ALTER TABLE predictions
    ADD CONSTRAINT chk_predictions_quality_overall_status
        CHECK (quality_overall_status IS NULL OR quality_overall_status IN (
            'TRUSTWORTHY', 'DEGRADED_UNCERTAIN', 'SENSOR_INTEGRITY_FAILURE', 'INSUFFICIENT_EVIDENCE'
        ));
