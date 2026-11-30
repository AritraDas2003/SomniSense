package com.somnisense.backend.prediction.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.EnumMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.LongAdder;

/**
 * Structured, non-sensitive operational observability for bounded late-data backfill decisions.
 *
 * <p>Never logs patient identifiers, clinical physiology arrays, or internal service credentials.
 */
@Component
public class BackfillObservability {

    private static final Logger log = LoggerFactory.getLogger(BackfillObservability.class);

    public enum BackfillEvent {
        NOT_COVERAGE_READY,
        COVERAGE_READY,
        SCHEDULED,
        STARTED,
        COMPLETED,
        REJECTED_BY_QUALITY_ENGINE,
        EXPIRED,
        ALREADY_CONSUMED,
        SKIPPED_IMMUTABLE
    }

    private final ConcurrentHashMap<BackfillEvent, LongAdder> counters = new ConcurrentHashMap<>();

    public BackfillObservability() {
        for (BackfillEvent event : BackfillEvent.values()) {
            counters.put(event, new LongAdder());
        }
    }

    public void record(BackfillEvent event, UUID sessionId, Instant windowStart, Instant windowEnd, String detail) {
        counters.computeIfAbsent(event, ignored -> new LongAdder()).increment();
        switch (event) {
            case SCHEDULED, STARTED, COMPLETED, REJECTED_BY_QUALITY_ENGINE -> log.info(
                    "Backfill event={} sessionId={} window=[{}, {}) detail={}",
                    event, sessionId, windowStart, windowEnd, detail);
            default -> log.debug(
                    "Backfill event={} sessionId={} window=[{}, {}) detail={}",
                    event, sessionId, windowStart, windowEnd, detail);
        }
    }

    public long getCount(BackfillEvent event) {
        LongAdder adder = counters.get(event);
        return adder != null ? adder.sum() : 0L;
    }

    public Map<BackfillEvent, Long> snapshot() {
        EnumMap<BackfillEvent, Long> snap = new EnumMap<>(BackfillEvent.class);
        for (BackfillEvent event : BackfillEvent.values()) {
            snap.put(event, getCount(event));
        }
        return snap;
    }

    public void reset() {
        counters.values().forEach(LongAdder::reset);
    }
}
