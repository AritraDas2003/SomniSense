package com.somnisense.backend.prediction.entity;

/**
 * Distinguishes standard transient-failure retries from bounded physical-device late-data backfills.
 */
public enum InferenceJobKind {
    RETRY,
    BACKFILL
}
