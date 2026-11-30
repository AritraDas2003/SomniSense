package com.somnisense.backend.prediction.service;

import com.somnisense.backend.common.domain.SensorDataContract;
import com.somnisense.backend.common.domain.SensorDataContract.ChannelValueClassification;
import com.somnisense.backend.reading.repository.SensorReadingRepository.ChannelReadingSlice;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Canonical Phase 3A.2 channel-wise coverage-readiness pre-check for bounded backfill scheduling.
 *
 * <p>Reuses {@link SensorDataContract} bounds and mirrors the 1 Hz channel-wise bucket resolution of
 * {@code ai-service/app/signal_processing.py::build_1hz_causal_grid_with_metadata} without duplicating
 * physiological anomaly detection (Phase 3B {@code sensor_quality.py} remains authoritative).
 */
public final class BackfillCoverageReadiness {

    public static final double CANONICAL_MIN_COVERAGE_FRACTION = 0.80;
    public static final int CANONICAL_MAX_GAP_SECONDS = 5;

    private BackfillCoverageReadiness() {
    }

    public record ChannelSample(
            UUID id,
            BigDecimal spo2,
            BigDecimal heartRate,
            Instant measuredAt,
            Instant receivedAt
    ) {
        public static ChannelSample from(ChannelReadingSlice slice) {
            return new ChannelSample(
                    slice.getId(),
                    slice.getSpo2(),
                    slice.getHeartRate(),
                    slice.getMeasuredAt(),
                    slice.getReceivedAt()
            );
        }
    }

    public record ChannelAssessment(
            String channel,
            int totalBuckets,
            int validBuckets,
            double validFraction,
            int longestGapSeconds,
            int outOfModelBuckets,
            int outOfStorageBuckets,
            boolean ready,
            String reason
    ) {
    }

    public record Assessment(
            boolean ready,
            ChannelAssessment spo2,
            ChannelAssessment hr,
            String reasonSummary
    ) {
        public boolean hasUnresolvedOutOfModelRange() {
            return spo2.outOfModelBuckets() > 0 || hr.outOfModelBuckets() > 0;
        }
    }

    public static Assessment evaluate(Instant windowStart, Instant windowEnd, List<ChannelSample> samples) {
        return evaluate(windowStart, windowEnd, samples, CANONICAL_MIN_COVERAGE_FRACTION, CANONICAL_MAX_GAP_SECONDS);
    }

    public static Assessment evaluate(
            Instant windowStart,
            Instant windowEnd,
            List<ChannelSample> samples,
            double minCoverageFraction,
            int maxAllowedGapSeconds
    ) {
        Objects.requireNonNull(windowStart, "windowStart");
        Objects.requireNonNull(windowEnd, "windowEnd");

        Duration span = Duration.between(windowStart, windowEnd);
        int totalBuckets = (int) span.getSeconds();
        if (totalBuckets <= 0 || span.getNano() != 0) {
            ChannelAssessment invalidSpo2 = emptyFailure("SPO2", Math.max(0, totalBuckets), "INVALID_WINDOW_DURATION");
            ChannelAssessment invalidHr = emptyFailure("HR", Math.max(0, totalBuckets), "INVALID_WINDOW_DURATION");
            return new Assessment(false, invalidSpo2, invalidHr, "INVALID_WINDOW_DURATION");
        }

        ChannelValueClassification[] spo2Buckets = new ChannelValueClassification[totalBuckets];
        ChannelValueClassification[] hrBuckets = new ChannelValueClassification[totalBuckets];
        Arrays.fill(spo2Buckets, ChannelValueClassification.MISSING);
        Arrays.fill(hrBuckets, ChannelValueClassification.MISSING);

        if (samples != null && !samples.isEmpty()) {
            List<ChannelSample> ordered = new ArrayList<>(samples);
            ordered.sort(BackfillCoverageReadiness::compareSamples);

            for (ChannelSample s : ordered) {
                Instant measuredAt = s.measuredAt();
                if (measuredAt == null || measuredAt.isBefore(windowStart) || !measuredAt.isBefore(windowEnd)) {
                    continue;
                }
                int bucket = (int) Duration.between(windowStart, measuredAt).getSeconds();
                if (bucket < 0 || bucket >= totalBuckets) {
                    continue;
                }
                ChannelValueClassification sClass = SensorDataContract.classifySpo2(s.spo2());
                if (sClass != ChannelValueClassification.MISSING) {
                    spo2Buckets[bucket] = sClass;
                }
                ChannelValueClassification hClass = SensorDataContract.classifyHeartRate(s.heartRate());
                if (hClass != ChannelValueClassification.MISSING) {
                    hrBuckets[bucket] = hClass;
                }
            }
        }

        ChannelAssessment spo2 = assessChannel("SPO2", spo2Buckets, minCoverageFraction, maxAllowedGapSeconds);
        ChannelAssessment hr = assessChannel("HR", hrBuckets, minCoverageFraction, maxAllowedGapSeconds);
        boolean ready = spo2.ready() && hr.ready();

        String reasonSummary;
        if (ready) {
            reasonSummary = String.format("READY(spo2=%d/%d gap=%ds, hr=%d/%d gap=%ds)",
                    spo2.validBuckets(), totalBuckets, spo2.longestGapSeconds(),
                    hr.validBuckets(), totalBuckets, hr.longestGapSeconds());
        } else {
            List<String> failures = new ArrayList<>(2);
            if (!spo2.ready()) {
                failures.add("SPO2:" + spo2.reason());
            }
            if (!hr.ready()) {
                failures.add("HR:" + hr.reason());
            }
            reasonSummary = String.join(";", failures);
        }
        return new Assessment(ready, spo2, hr, reasonSummary);
    }

    private static ChannelAssessment assessChannel(
            String channelName,
            ChannelValueClassification[] buckets,
            double minCoverageFraction,
            int maxAllowedGapSeconds
    ) {
        int totalBuckets = buckets.length;
        int validBuckets = 0;
        int outOfModelBuckets = 0;
        int outOfStorageBuckets = 0;
        int longestGap = 0;
        int currentGap = 0;

        for (ChannelValueClassification status : buckets) {
            if (status == ChannelValueClassification.OUT_OF_MODEL_RANGE) {
                outOfModelBuckets++;
            } else if (status == ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE) {
                outOfStorageBuckets++;
            }

            if (status == ChannelValueClassification.VALID_MODEL_INPUT) {
                validBuckets++;
                currentGap = 0;
            } else {
                currentGap++;
                if (currentGap > longestGap) {
                    longestGap = currentGap;
                }
            }
        }

        double validFraction = (double) validBuckets / (double) totalBuckets;
        boolean outOfModelBlocked = outOfModelBuckets > 0;
        boolean coverageOk = validFraction >= minCoverageFraction;
        boolean gapOk = longestGap <= maxAllowedGapSeconds;
        boolean ready = !outOfModelBlocked && coverageOk && gapOk;

        String reason;
        if (ready) {
            reason = "READY";
        } else if (outOfModelBlocked) {
            reason = "UNRESOLVED_OUT_OF_MODEL_RANGE(" + outOfModelBuckets + ")";
        } else if (!coverageOk && !gapOk) {
            reason = String.format("COVERAGE_%d/%d_GAP_%dS", validBuckets, totalBuckets, longestGap);
        } else if (!coverageOk) {
            reason = String.format("COVERAGE_%d/%d", validBuckets, totalBuckets);
        } else {
            reason = String.format("GAP_%dS", longestGap);
        }

        return new ChannelAssessment(
                channelName,
                totalBuckets,
                validBuckets,
                validFraction,
                longestGap,
                outOfModelBuckets,
                outOfStorageBuckets,
                ready,
                reason
        );
    }

    private static ChannelAssessment emptyFailure(String channel, int totalBuckets, String reason) {
        return new ChannelAssessment(channel, totalBuckets, 0, 0.0, totalBuckets, 0, 0, false, reason);
    }

    private static int compareSamples(ChannelSample a, ChannelSample b) {
        int cmp = a.measuredAt().compareTo(b.measuredAt());
        if (cmp != 0) {
            return cmp;
        }
        Instant ar = a.receivedAt() != null ? a.receivedAt() : a.measuredAt();
        Instant br = b.receivedAt() != null ? b.receivedAt() : b.measuredAt();
        cmp = ar.compareTo(br);
        if (cmp != 0) {
            return cmp;
        }
        String aId = a.id() != null ? a.id().toString() : "";
        String bId = b.id() != null ? b.id().toString() : "";
        return aId.compareTo(bId);
    }
}
