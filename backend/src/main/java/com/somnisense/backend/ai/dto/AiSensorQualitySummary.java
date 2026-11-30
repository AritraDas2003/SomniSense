package com.somnisense.backend.ai.dto;

import java.util.List;

/**
 * Structured Phase 3B sensor-quality assessment returned by the Python AI sidecar.
 */
public record AiSensorQualitySummary(
        String qualityEngineVersion,
        String overallStatus,
        String modelGateStatus,
        Boolean modelEligible,
        String spo2Status,
        String hrStatus,
        List<String> reasonCodes,
        String summary
) {
}
