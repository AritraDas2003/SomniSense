package com.somnisense.backend.report.dto;

import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.session.dto.SessionResponse;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Complete record of one monitoring session, gathered by the server (not from a loaded page).
 *
 * Readings are summarised per minute so that long sessions stay small; every stored reading is counted.
 * Prediction windows overlap, so the counts are WINDOWS, never events, and no clinical index is derived.
 * Contact details and medical notes are deliberately not part of the report.
 */
public record SessionReportResponse(
        Instant generatedAt,
        String disclaimer,
        SessionResponse session,
        PatientInfo patient,
        DeviceInfo device,
        SimulationInfo simulation,
        ReadingSummary readings,
        List<ReadingBucket> readingSeries,
        boolean readingSeriesTruncated,
        PredictionSummary predictionSummary,
        List<PredictionResponse> predictions,
        boolean predictionsTruncated
) {

    public record PatientInfo(UUID id, String patientCode, String fullName, String alias, String sourceType) {
    }

    public record DeviceInfo(UUID id, String deviceCode, String deviceType, String modelName) {
    }

    /** Settings of the simulator run, present only for simulated sessions that started the simulator. */
    public record SimulationInfo(String scenarioId, long seed, BigDecimal cadenceHz, BigDecimal playbackSpeed,
                                 String qualityPreset, String status) {
    }

    public record Stats(BigDecimal min, BigDecimal max, BigDecimal average) {
    }

    /** All stored readings of the session. Missing values are counted separately and never treated as zero. */
    public record ReadingSummary(long totalReadings, long spo2Readings, long heartRateReadings,
                                 Instant firstMeasuredAt, Instant lastMeasuredAt, Stats spo2, Stats heartRate) {
    }

    /** One minute of readings. Averages are null when the minute has no value for that signal. */
    public record ReadingBucket(Instant minute, long readingCount,
                                long spo2Count, BigDecimal spo2Average, BigDecimal spo2Min, BigDecimal spo2Max,
                                long heartRateCount, BigDecimal heartRateAverage, BigDecimal heartRateMin,
                                BigDecimal heartRateMax) {
    }

    public record PredictionSummary(long totalWindows, Map<String, Long> byStatus, Map<String, Long> byClass,
                                    long reviewPending, long reviewed, List<String> modelVersions,
                                    Instant firstWindowStart, Instant lastWindowEnd) {
    }
}
