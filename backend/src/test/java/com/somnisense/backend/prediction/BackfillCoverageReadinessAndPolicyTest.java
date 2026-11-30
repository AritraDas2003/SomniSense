package com.somnisense.backend.prediction;

import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.Assessment;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.ChannelSample;
import com.somnisense.backend.prediction.service.BackfillEligibilityPolicy;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 3A.2 unit verification for Test B readiness boundaries, canonical per-channel aggregation
 * semantics, and recoverable-rejection eligibility rules.
 */
class BackfillCoverageReadinessAndPolicyTest {

    private static final Instant WIN_START = Instant.parse("2026-11-28T10:00:00Z");
    private static final Instant WIN_END = WIN_START.plusSeconds(60);

    @Test
    void enforcesCanonical48Of60AndMax5SecondGapPerChannelIndependently() {
        // 1. 47/60 valid samples (spread missingness so longestGap <= 1s): NOT READY
        Set<Integer> miss13Spread = Set.of(2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50);
        Assessment a47 = evalWithMasks(miss13Spread, miss13Spread);
        assertThat(a47.ready()).isFalse();
        assertThat(a47.spo2().validBuckets()).isEqualTo(47);
        assertThat(a47.hr().validBuckets()).isEqualTo(47);

        // 2. Exactly 48/60 with longestGap == 5s -> READY
        // Missing: [10..15) (5s), [25..30) (5s), [40..42) (2s) = 12 missing -> 48 valid
        Set<Integer> miss12MaxGap5 = Set.of(10, 11, 12, 13, 14, 25, 26, 27, 28, 29, 40, 41);
        Assessment a48Gap5 = evalWithMasks(miss12MaxGap5, miss12MaxGap5);
        assertThat(a48Gap5.ready()).isTrue();
        assertThat(a48Gap5.spo2().validBuckets()).isEqualTo(48);
        assertThat(a48Gap5.spo2().longestGapSeconds()).isEqualTo(5);

        // 3. 49/60 with longestGap <= 5s -> READY
        Set<Integer> miss11Gap4 = Set.of(10, 11, 12, 13, 25, 26, 27, 28, 40, 41, 42);
        Assessment a49 = evalWithMasks(miss11Gap4, miss11Gap4);
        assertThat(a49.ready()).isTrue();

        // 4. One channel at 48/60 and sibling at 47/60 -> NOT READY (independent channels)
        assertThat(evalWithMasks(miss12MaxGap5, miss13Spread).ready()).isFalse();
        assertThat(evalWithMasks(miss13Spread, miss12MaxGap5).ready()).isFalse();

        // 5. Section 4.2 asymmetric checks: 55/60 vs 50/60 READY; 60/60 vs 35/60 NOT READY; 45/60 vs 60/60 NOT READY
        Set<Integer> miss5 = Set.of(5, 6, 7, 8, 9);
        Set<Integer> miss10 = Set.of(5, 6, 7, 8, 9, 20, 21, 22, 23, 24);
        assertThat(evalWithMasks(miss5, miss10).ready()).isTrue();

        Set<Integer> miss25 = new java.util.HashSet<>();
        for (int i = 0; i < 25; i++) {
            miss25.add(i);
        }
        assertThat(evalWithMasks(Set.of(), miss25).ready()).isFalse();

        Set<Integer> miss15 = Set.of(0, 1, 2, 3, 4, 20, 21, 22, 23, 24, 40, 41, 42, 43, 44);
        assertThat(evalWithMasks(miss15, Set.of()).ready()).isFalse();

        // 6. 50/60 (and 48/60) with a 6-second gap -> NOT READY
        Set<Integer> miss10Gap6 = Set.of(10, 11, 12, 13, 14, 15, 30, 31, 32, 33);
        Set<Integer> miss12Gap6 = Set.of(10, 11, 12, 13, 14, 15, 30, 31, 32, 33, 45, 46);
        Assessment a50Gap6 = evalWithMasks(Set.of(), miss10Gap6);
        assertThat(a50Gap6.ready()).isFalse();
        assertThat(a50Gap6.hr().longestGapSeconds()).isEqualTo(6);

        Assessment a48Gap6 = evalWithMasks(miss12Gap6, miss12Gap6);
        assertThat(a48Gap6.ready()).isFalse();
        assertThat(a48Gap6.spo2().longestGapSeconds()).isEqualTo(6);

        // 7. Missing both channels -> NOT READY
        Assessment empty = BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, List.of());
        assertThat(empty.ready()).isFalse();
        assertThat(empty.spo2().validBuckets()).isZero();
        assertThat(empty.hr().validBuckets()).isZero();
    }

    @Test
    void respectsDuplicateBucketsPartialNullMergeOutOfModelRangeAndDeterministicTieBreaking() {
        // Duplicate samples inside bucket 0 must NOT inflate distinct 1s bucket count beyond 39/60
        List<ChannelSample> dupHeavy = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            dupHeavy.add(sample(0, i, "96.00", "68.00", WIN_START.plusSeconds(i), UUID.randomUUID()));
        }
        for (int s = 1; s < 39; s++) {
            dupHeavy.add(sample(s, 0, "96.00", "68.00", WIN_START.plusSeconds(s), UUID.randomUUID()));
        }
        Assessment dupRes = BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, dupHeavy);
        assertThat(dupRes.ready()).isFalse();
        assertThat(dupRes.spo2().validBuckets()).isEqualTo(39);

        // Partial-null split across all 60 seconds -> merged per channel -> READY
        List<ChannelSample> partialNulls = new ArrayList<>();
        for (int s = 0; s < 60; s++) {
            partialNulls.add(sample(s, 100, "95.50", null, WIN_START.plusSeconds(s), UUID.randomUUID()));
            partialNulls.add(sample(s, 500, null, "69.00", WIN_START.plusSeconds(s + 1), UUID.randomUUID()));
        }
        Collections.shuffle(partialNulls);
        assertThat(BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, partialNulls).ready()).isTrue();

        // Out-of-model SpO2=45% blocks readiness even when 60/60 buckets exist
        List<ChannelSample> withOutOfModel = new ArrayList<>();
        for (int s = 0; s < 60; s++) {
            String spo2 = (s == 12) ? "45.00" : "96.00";
            withOutOfModel.add(sample(s, 0, spo2, "68.00", WIN_START.plusSeconds(s), UUID.randomUUID()));
        }
        Assessment oomRes = BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, withOutOfModel);
        assertThat(oomRes.ready()).isFalse();
        assertThat(oomRes.hasUnresolvedOutOfModelRange()).isTrue();
        assertThat(oomRes.spo2().outOfModelBuckets()).isEqualTo(1);

        // Late valid sample overriding out-of-model in same bucket resolves readiness (45 -> 95)
        withOutOfModel.add(sample(12, 0, "95.00", null, WIN_START.plusSeconds(90), UUID.randomUUID()));
        Assessment resolved = BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, withOutOfModel);
        assertThat(resolved.ready()).isTrue();
        assertThat(resolved.hasUnresolvedOutOfModelRange()).isFalse();

        // UUID unsigned tie-break parity (0... < f...): higher string UUID 'f...' wins when timestamps match
        UUID lowId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID highId = UUID.fromString("ffffffff-ffff-ffff-ffff-ffffffffffff");
        List<ChannelSample> uuidTie = new ArrayList<>();
        for (int s = 0; s < 60; s++) {
            if (s != 5) {
                uuidTie.add(sample(s, 0, "96.00", "68.00", WIN_START.plusSeconds(60), UUID.randomUUID()));
            }
        }
        uuidTie.add(sample(5, 0, "45.00", "68.00", WIN_START.plusSeconds(60), lowId));
        uuidTie.add(sample(5, 0, "96.00", "68.00", WIN_START.plusSeconds(60), highId));
        assertThat(BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, uuidTie).ready()).isTrue();
    }

    @Test
    void eligibleRejectionPolicyAllowsRecoverableCoverageAndBlocksIntegrityFailures() {
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("INSUFFICIENT_EVIDENCE", InputQualityStatus.REJECTED, "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY")))
                .isTrue();
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("INSUFFICIENT_EVIDENCE", InputQualityStatus.REJECTED, "REJECT_EMPTY")))
                .isTrue();
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("INSUFFICIENT_EVIDENCE", InputQualityStatus.REJECTED, "SPO2:REJECT_GAP_DOMINATED_20S")))
                .isTrue();
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("INSUFFICIENT_EVIDENCE", InputQualityStatus.REJECTED, "HR:REJECT_INSUFFICIENT_COVERAGE_33PCT;STALE_SENSOR_DATA")))
                .isTrue();
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("DEGRADED_UNCERTAIN", InputQualityStatus.DEGRADED, "SPO2:SENSITIVITY_ONLY_COVERAGE_67PCT;HR:SENSITIVITY_ONLY_GAP_8S")))
                .isTrue();

        // Non-recoverable integrity, out-of-model, malformed, noise, flatline, drift, motion artifact
        for (String badReason : List.of(
                "SPO2:OUT_OF_MODEL_RANGE",
                "SPO2:OUT_OF_MODEL_RANGE;HR:REJECT_EMPTY",
                "SPO2:REJECT_INVALID_VALUES",
                "SPO2_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE",
                "HR_FLATLINE_SUSPECTED;PARTIAL_CHANNEL_FAILURE",
                "EXCESSIVE_SIGNAL_NOISE",
                "POSSIBLE_MOTION_ARTIFACT",
                "SENSOR_DRIFT_SUSPECTED",
                "QUALITY_ENGINE_INTERNAL_ERROR"
        )) {
            assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                    rejectedPred("SENSOR_INTEGRITY_FAILURE", InputQualityStatus.REJECTED, badReason)))
                    .as("Expected ineligible for %s", badReason)
                    .isFalse();
        }

        // Mixed coverage + integrity failure must NOT trigger backfill
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(
                rejectedPred("DEGRADED_UNCERTAIN", InputQualityStatus.DEGRADED, "POSSIBLE_MOTION_ARTIFACT;SPO2:SENSITIVITY_ONLY_GAP_6S")))
                .isFalse();

        // Non-REJECTED predictions are never eligible
        Prediction completed = new Prediction(
                UUID.randomUUID(), "phase7_model_c:1.0.0", WIN_START, WIN_END,
                PredictedClass.NORMAL, new BigDecimal("0.100000"), PredictionStatus.COMPLETED, InputQualityStatus.VALID,
                WIN_END.plusSeconds(1), 5, null);
        assertThat(BackfillEligibilityPolicy.isRecoverableRejection(completed)).isFalse();
    }

    private static Assessment evalWithMasks(Set<Integer> missingSpo2, Set<Integer> missingHr) {
        List<ChannelSample> list = new ArrayList<>();
        for (int s = 0; s < 60; s++) {
            String spo2 = missingSpo2.contains(s) ? null : "96.00";
            String hr = missingHr.contains(s) ? null : "68.00";
            if (spo2 != null || hr != null) {
                list.add(sample(s, 0, spo2, hr, WIN_START.plusSeconds(s + 1), UUID.randomUUID()));
            }
        }
        return BackfillCoverageReadiness.evaluate(WIN_START, WIN_END, list);
    }

    private static ChannelSample sample(int sec, int millis, String spo2, String hr, Instant receivedAt, UUID id) {
        return new ChannelSample(
                id,
                spo2 != null ? new BigDecimal(spo2) : null,
                hr != null ? new BigDecimal(hr) : null,
                WIN_START.plusSeconds(sec).plusMillis(millis),
                receivedAt
        );
    }

    private static Prediction rejectedPred(String overallStatus, InputQualityStatus qualityStatus, String reason) {
        return new Prediction(
                UUID.randomUUID(), "phase7_model_c:1.0.0", WIN_START, WIN_END,
                null, null, PredictionStatus.REJECTED, qualityStatus,
                WIN_END.plusSeconds(10), 4, reason,
                "phase3b_sqe:1.0.0", overallStatus, "REJECTED", "REJECTED", reason, "summary");
    }
}
