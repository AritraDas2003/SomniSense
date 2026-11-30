package com.somnisense.backend.prediction.service;

import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Determines which {@link PredictionStatus#REJECTED} windows represent genuinely recoverable
 * missing-telemetry or gap conditions eligible for bounded backfill, excluding sensor-integrity,
 * malformed-input, noise, drift, flatline, and unresolved out-of-model rejections.
 */
public final class BackfillEligibilityPolicy {

    private static final String QUALITY_INTEGRITY_FAILURE = "SENSOR_INTEGRITY_FAILURE";

    private BackfillEligibilityPolicy() {
    }

    public static boolean isRecoverableRejection(Prediction prediction) {
        if (prediction == null || prediction.getPredictionStatus() != PredictionStatus.REJECTED) {
            return false;
        }
        if (QUALITY_INTEGRITY_FAILURE.equalsIgnoreCase(prediction.getQualityOverallStatus())) {
            return false;
        }

        List<String> tokens = extractTokens(prediction.getQualityReasonCodes(), prediction.getErrorMessage());
        if (tokens.isEmpty()) {
            return false;
        }

        for (String token : tokens) {
            if (!isRecoverableToken(token)) {
                return false;
            }
        }
        return true;
    }

    private static List<String> extractTokens(String qualityReasonCodes, String errorMessage) {
        List<String> tokens = new ArrayList<>();
        collectTokens(qualityReasonCodes, tokens);
        collectTokens(errorMessage, tokens);
        return tokens;
    }

    private static void collectTokens(String raw, List<String> sink) {
        if (raw == null || raw.isBlank()) {
            return;
        }
        for (String part : raw.split(";")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                sink.add(trimmed);
            }
        }
    }

    static boolean isRecoverableToken(String rawToken) {
        String normalized = rawToken.trim().toUpperCase(Locale.ROOT);
        if (normalized.startsWith("SPO2:")) {
            normalized = normalized.substring("SPO2:".length());
        } else if (normalized.startsWith("HR:")) {
            normalized = normalized.substring("HR:".length());
        }

        return normalized.equals("REJECT_EMPTY")
                || normalized.equals("STALE_SENSOR_DATA")
                || normalized.startsWith("REJECT_GAP_DOMINATED_")
                || normalized.startsWith("REJECT_INSUFFICIENT_COVERAGE_")
                || normalized.startsWith("SENSITIVITY_ONLY_COVERAGE_")
                || normalized.startsWith("SENSITIVITY_ONLY_GAP_")
                || normalized.equals("SENSITIVITY_ONLY_DEGRADED_CHANNEL");
    }
}
