package com.somnisense.backend.prediction.dto;

import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import com.somnisense.backend.ai.dto.AiSensorQualitySummary;
import com.somnisense.backend.prediction.entity.Prediction;

import java.util.Arrays;
import java.util.List;

/**
 * Public API representation of Phase 3B sensor-quality metadata for a window prediction.
 * Null for historical predictions recorded prior to Phase 3C (never fabricated).
 */
@JsonPropertyOrder({
        "qualityEngineVersion", "overallStatus", "modelEligible",
        "spo2Status", "hrStatus", "reasonCodes", "summary"
})
public record SensorQualityInfo(
        String qualityEngineVersion,
        String overallStatus,
        boolean modelEligible,
        String spo2Status,
        String hrStatus,
        List<String> reasonCodes,
        String summary
) {
    public static SensorQualityInfo fromSidecar(AiSensorQualitySummary s) {
        if (s == null) {
            return null;
        }
        return new SensorQualityInfo(
                s.qualityEngineVersion(),
                s.overallStatus(),
                Boolean.TRUE.equals(s.modelEligible()),
                s.spo2Status(),
                s.hrStatus(),
                s.reasonCodes() == null ? List.of() : List.copyOf(s.reasonCodes()),
                s.summary()
        );
    }

    public static SensorQualityInfo fromEntity(Prediction p) {
        if (p == null || (p.getQualityOverallStatus() == null && p.getQualityEngineVersion() == null)) {
            return null;
        }
        List<String> codes = (p.getQualityReasonCodes() == null || p.getQualityReasonCodes().isBlank())
                ? List.of()
                : Arrays.stream(p.getQualityReasonCodes().split(";"))
                        .map(String::trim)
                        .filter(c -> !c.isEmpty())
                        .toList();
        return new SensorQualityInfo(
                p.getQualityEngineVersion(),
                p.getQualityOverallStatus(),
                "TRUSTWORTHY".equals(p.getQualityOverallStatus()),
                p.getSpo2ChannelQuality(),
                p.getHrChannelQuality(),
                codes,
                p.getQualitySummary()
        );
    }

    public static String joinReasonCodes(List<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return null;
        }
        String joined = String.join(";", codes);
        return joined.isBlank() ? null : joined;
    }
}
