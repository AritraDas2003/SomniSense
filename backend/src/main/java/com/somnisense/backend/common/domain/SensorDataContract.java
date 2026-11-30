package com.somnisense.backend.common.domain;

import java.math.BigDecimal;

/**
 * Canonical Phase 3A sensor-value boundaries shared between Spring Boot ingestion and Python Model C.
 *
 * <p>Physical storage accepts [40, 100] % for SpO2 and [20, 250] BPM for heart rate so extreme
 * physiological telemetry is never silently dropped before review, while Model C inference accepts
 * [50, 100] % SpO2 and [30, 220] BPM heart rate. Readings stored inside storage bounds but outside
 * Model C bounds are explicitly classified as {@link ChannelValueClassification#OUT_OF_MODEL_RANGE}.
 */
public final class SensorDataContract {

    public static final BigDecimal SPO2_STORAGE_MIN = new BigDecimal("40.00");
    public static final BigDecimal SPO2_STORAGE_MAX = new BigDecimal("100.00");
    public static final BigDecimal SPO2_MODEL_MIN = new BigDecimal("50.00");
    public static final BigDecimal SPO2_MODEL_MAX = new BigDecimal("100.00");

    public static final BigDecimal HR_STORAGE_MIN = new BigDecimal("20.00");
    public static final BigDecimal HR_STORAGE_MAX = new BigDecimal("250.00");
    public static final BigDecimal HR_MODEL_MIN = new BigDecimal("30.00");
    public static final BigDecimal HR_MODEL_MAX = new BigDecimal("220.00");

    public enum ChannelValueClassification {
        MISSING,
        OUT_OF_PHYSICAL_STORAGE_RANGE,
        OUT_OF_MODEL_RANGE,
        VALID_MODEL_INPUT
    }

    private SensorDataContract() {
    }

    public static ChannelValueClassification classifySpo2(BigDecimal value) {
        return classify(value, SPO2_STORAGE_MIN, SPO2_STORAGE_MAX, SPO2_MODEL_MIN, SPO2_MODEL_MAX);
    }

    public static ChannelValueClassification classifyHeartRate(BigDecimal value) {
        return classify(value, HR_STORAGE_MIN, HR_STORAGE_MAX, HR_MODEL_MIN, HR_MODEL_MAX);
    }

    public static boolean isOutsideStorageRange(BigDecimal value, BigDecimal storageMin, BigDecimal storageMax) {
        return value != null && (value.compareTo(storageMin) < 0 || value.compareTo(storageMax) > 0);
    }

    public static boolean isAnyChannelOutOfModelRange(BigDecimal spo2, BigDecimal heartRate) {
        return classifySpo2(spo2) == ChannelValueClassification.OUT_OF_MODEL_RANGE
                || classifyHeartRate(heartRate) == ChannelValueClassification.OUT_OF_MODEL_RANGE;
    }

    private static ChannelValueClassification classify(
            BigDecimal value,
            BigDecimal storageMin,
            BigDecimal storageMax,
            BigDecimal modelMin,
            BigDecimal modelMax
    ) {
        if (value == null) {
            return ChannelValueClassification.MISSING;
        }
        if (value.compareTo(modelMin) >= 0 && value.compareTo(modelMax) <= 0) {
            return ChannelValueClassification.VALID_MODEL_INPUT;
        }
        if (value.compareTo(storageMin) >= 0 && value.compareTo(storageMax) <= 0) {
            return ChannelValueClassification.OUT_OF_MODEL_RANGE;
        }
        return ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE;
    }
}
