package com.somnisense.backend.prediction.service;

import com.somnisense.backend.ai.config.AiSchedulerProperties;
import com.somnisense.backend.common.exception.ConflictException;
import com.somnisense.backend.common.exception.InvalidRequestException;
import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.prediction.dto.RecordPredictionCommand;
import com.somnisense.backend.prediction.dto.RecordPredictionResult;
import com.somnisense.backend.prediction.dto.SensorQualityInfo;
import com.somnisense.backend.prediction.entity.InferenceJobKind;
import com.somnisense.backend.prediction.entity.InferenceJobStatus;
import com.somnisense.backend.prediction.entity.InferenceWindowJob;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.repository.InferenceWindowJobRepository;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.Assessment;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.ChannelSample;
import com.somnisense.backend.prediction.service.BackfillObservability.BackfillEvent;
import com.somnisense.backend.reading.repository.SensorReadingRepository;
import com.somnisense.backend.reading.repository.SensorReadingRepository.ChannelReadingSlice;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.entity.SessionStatus;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static com.somnisense.backend.common.util.Strings.clean;

/**
 * Atomic persistence for scheduled inference window evaluations and durable retry state transitions.
 *
 * Defaults per Stage 4 audit v2.3 (configurable via AiSchedulerProperties):
 * - 1 initial attempt + 3 retries = 4 maximum total attempts.
 * - Backoff schedule: +10s after attempt 1, +30s after attempt 2, +90s after attempt 3.
 * - Terminal ERROR rows are written to "predictions" ONLY on non-retryable errors or after exhaustion.
 */
@Service
public class InferenceJobService {

    public static final int MAX_ATTEMPTS = 4;
    private static final List<Long> DEFAULT_BACKOFF_SECONDS = List.of(10L, 30L, 90L);

    private static final Duration DEFAULT_BACKFILL_MAX_AGE = Duration.ofSeconds(180);
    private static final int DEFAULT_MAX_BACKFILL_REEVALUATIONS = 1;

    private final InferenceWindowJobRepository jobRepository;
    private final PredictionService predictionService;
    private final PredictionRepository predictionRepository;
    private final SensorReadingRepository readingRepository;
    private final MonitoringSessionRepository sessionRepository;
    private final TransactionTemplate transactionTemplate;
    private final TransactionTemplate requiresNewTransactionTemplate;
    private final BackfillObservability backfillObservability;
    private final int maxAttempts;
    private final List<Long> backoffSeconds;
    private final Duration backfillMaxAge;
    private final int maxBackfillReevaluations;

    public InferenceJobService(InferenceWindowJobRepository jobRepository,
                               PredictionService predictionService,
                               MonitoringSessionRepository sessionRepository,
                               AiSchedulerProperties schedulerProperties,
                               PlatformTransactionManager transactionManager) {
        this(jobRepository, predictionService, null, null, sessionRepository,
                schedulerProperties, transactionManager, new BackfillObservability());
    }

    public InferenceJobService(InferenceWindowJobRepository jobRepository,
                               PredictionService predictionService,
                               PredictionRepository predictionRepository,
                               MonitoringSessionRepository sessionRepository,
                               AiSchedulerProperties schedulerProperties,
                               PlatformTransactionManager transactionManager) {
        this(jobRepository, predictionService, predictionRepository, null, sessionRepository,
                schedulerProperties, transactionManager, new BackfillObservability());
    }

    @Autowired
    public InferenceJobService(InferenceWindowJobRepository jobRepository,
                               PredictionService predictionService,
                               PredictionRepository predictionRepository,
                               SensorReadingRepository readingRepository,
                               MonitoringSessionRepository sessionRepository,
                               AiSchedulerProperties schedulerProperties,
                               PlatformTransactionManager transactionManager,
                               BackfillObservability backfillObservability) {
        this.jobRepository = jobRepository;
        this.predictionService = predictionService;
        this.predictionRepository = predictionRepository;
        this.readingRepository = readingRepository;
        this.sessionRepository = sessionRepository;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        TransactionTemplate requiresNew = new TransactionTemplate(transactionManager);
        requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.requiresNewTransactionTemplate = requiresNew;
        this.backfillObservability = backfillObservability != null ? backfillObservability : new BackfillObservability();
        this.maxAttempts = schedulerProperties != null ? schedulerProperties.getMaxRetryAttempts() : MAX_ATTEMPTS;
        this.backoffSeconds = schedulerProperties != null && !schedulerProperties.getRetryBackoffSeconds().isEmpty()
                ? schedulerProperties.getRetryBackoffSeconds()
                : DEFAULT_BACKOFF_SECONDS;
        this.backfillMaxAge = schedulerProperties != null && schedulerProperties.getBackfillMaxAge() != null
                ? schedulerProperties.getBackfillMaxAge()
                : DEFAULT_BACKFILL_MAX_AGE;
        this.maxBackfillReevaluations = schedulerProperties != null
                ? schedulerProperties.getMaxBackfillReevaluations()
                : DEFAULT_MAX_BACKFILL_REEVALUATIONS;
    }

    public BackfillObservability getBackfillObservability() {
        return backfillObservability;
    }

    /**
     * Evaluates bounded backfill eligibility and per-channel coverage readiness for PHYSICAL-device
     * predictions overlapping [minMeasuredAt, maxMeasuredAt], scheduling at most one BACKFILL job only
     * once canonical SpO2 and HR readiness criteria are met. Runs in a dedicated transaction so
     * valid ingested sensor readings are never rolled back.
     */
    public int scheduleBackfillIfEligible(UUID sessionId, String modelVersion,
                                          Instant minMeasuredAt, Instant maxMeasuredAt, Instant receivedAt) {
        if (predictionRepository == null || maxBackfillReevaluations <= 0
                || sessionId == null || modelVersion == null
                || minMeasuredAt == null || maxMeasuredAt == null) {
            return 0;
        }
        Integer scheduled = requiresNewTransactionTemplate.execute(tx -> {
            Instant effectiveNow = receivedAt != null ? receivedAt : Instant.now();
            Optional<MonitoringSession> session = sessionRepository.findById(sessionId);
            if (session.isEmpty() || session.get().getStatus() == SessionStatus.CANCELLED) {
                return 0;
            }
            Instant oldestAllowedWindowEnd = effectiveNow.minus(backfillMaxAge);
            List<Prediction> overlapping = predictionRepository.findOverlappingForBackfillInspection(
                    sessionId, modelVersion, minMeasuredAt, maxMeasuredAt);
            if (overlapping.isEmpty()) {
                return 0;
            }

            List<Prediction> eligibleCandidates = new ArrayList<>();
            Instant overallMinStart = null;
            Instant overallMaxEnd = null;

            for (Prediction p : overlapping) {
                if (p.getPredictionStatus() != PredictionStatus.REJECTED) {
                    backfillObservability.record(BackfillEvent.SKIPPED_IMMUTABLE,
                            sessionId, p.getWindowStart(), p.getWindowEnd(),
                            "status=" + p.getPredictionStatus());
                    continue;
                }
                if (p.getWindowEnd().isBefore(oldestAllowedWindowEnd)) {
                    backfillObservability.record(BackfillEvent.EXPIRED,
                            sessionId, p.getWindowStart(), p.getWindowEnd(),
                            "windowEndBefore=" + oldestAllowedWindowEnd);
                    continue;
                }
                if (p.getBackfillCount() >= maxBackfillReevaluations) {
                    backfillObservability.record(BackfillEvent.ALREADY_CONSUMED,
                            sessionId, p.getWindowStart(), p.getWindowEnd(),
                            "backfillCount=" + p.getBackfillCount());
                    continue;
                }
                if (!BackfillEligibilityPolicy.isRecoverableRejection(p)) {
                    backfillObservability.record(BackfillEvent.SKIPPED_IMMUTABLE,
                            sessionId, p.getWindowStart(), p.getWindowEnd(),
                            "nonRecoverableRejection=" + p.getErrorMessage());
                    continue;
                }
                eligibleCandidates.add(p);
                if (overallMinStart == null || p.getWindowStart().isBefore(overallMinStart)) {
                    overallMinStart = p.getWindowStart();
                }
                if (overallMaxEnd == null || p.getWindowEnd().isAfter(overallMaxEnd)) {
                    overallMaxEnd = p.getWindowEnd();
                }
            }

            if (eligibleCandidates.isEmpty() || readingRepository == null) {
                return 0;
            }

            // Single bounded indexed query across the union [overallMinStart, overallMaxEnd) (zero N+1)
            List<ChannelReadingSlice> slices = readingRepository.findChannelSliceOrdered(
                    sessionId, overallMinStart, overallMaxEnd);
            List<ChannelSample> allSamples = new ArrayList<>(slices.size());
            for (ChannelReadingSlice slice : slices) {
                allSamples.add(ChannelSample.from(slice));
            }

            int count = 0;
            for (Prediction candidate : eligibleCandidates) {
                List<ChannelSample> windowSamples = sliceWindow(
                        allSamples, candidate.getWindowStart(), candidate.getWindowEnd());
                Assessment assessment = BackfillCoverageReadiness.evaluate(
                        candidate.getWindowStart(), candidate.getWindowEnd(), windowSamples);
                if (!assessment.ready()) {
                    backfillObservability.record(BackfillEvent.NOT_COVERAGE_READY,
                            sessionId, candidate.getWindowStart(), candidate.getWindowEnd(),
                            assessment.reasonSummary());
                    continue;
                }
                backfillObservability.record(BackfillEvent.COVERAGE_READY,
                        sessionId, candidate.getWindowStart(), candidate.getWindowEnd(),
                        assessment.reasonSummary());
                int affected = jobRepository.scheduleBackfillAtomic(
                        UUID.randomUUID(),
                        sessionId,
                        modelVersion,
                        candidate.getWindowStart(),
                        candidate.getWindowEnd(),
                        effectiveNow,
                        effectiveNow
                );
                if (affected > 0) {
                    count++;
                    backfillObservability.record(BackfillEvent.SCHEDULED,
                            sessionId, candidate.getWindowStart(), candidate.getWindowEnd(),
                            assessment.reasonSummary());
                } else {
                    backfillObservability.record(BackfillEvent.ALREADY_CONSUMED,
                            sessionId, candidate.getWindowStart(), candidate.getWindowEnd(),
                            "atomicUpsertNoOp");
                }
            }
            return count;
        });
        return scheduled != null ? scheduled : 0;
    }

    private static List<ChannelSample> sliceWindow(List<ChannelSample> sortedSamples,
                                                   Instant windowStart,
                                                   Instant windowEnd) {
        List<ChannelSample> windowSamples = new ArrayList<>();
        for (ChannelSample sample : sortedSamples) {
            Instant m = sample.measuredAt();
            if (!m.isBefore(windowStart) && m.isBefore(windowEnd)) {
                windowSamples.add(sample);
            }
        }
        return windowSamples;
    }

    /**
     * Atomically applies a bounded backfill update to an existing REJECTED prediction row using CAS,
     * preserving initial quality/rejection metadata, and completes the corresponding BACKFILL job.
     */
    public RecordPredictionResult recordBackfillSuccess(RecordPredictionCommand command, Instant now) {
        if (command == null || command.getSessionId() == null) {
            throw new InvalidRequestException("Prediction payload and sessionId are required");
        }
        String modelVersion = clean(command.getModelVersion());
        if (modelVersion == null || command.getWindowStart() == null || command.getWindowEnd() == null
                || !command.getWindowStart().isBefore(command.getWindowEnd())) {
            throw new InvalidRequestException("Valid modelVersion and window bounds are required");
        }
        PredictionStatus newStatus = command.getPredictionStatus();
        if (newStatus == null || command.getProcessedAt() == null) {
            throw new InvalidRequestException("predictionStatus and processedAt are required");
        }
        String cleanError = clean(command.getErrorMessage());
        InputQualityStatus newQuality = (newStatus == PredictionStatus.REJECTED && command.getInputQualityStatus() == null)
                ? InputQualityStatus.REJECTED
                : command.getInputQualityStatus();
        BigDecimal normalizedConfidence = PredictionService.validateStatusPayload(
                command, newStatus, newQuality, cleanError);

        return transactionTemplate.execute(tx -> {
            Instant effectiveNow = now != null ? now : Instant.now();
            Optional<MonitoringSession> session = sessionRepository.findById(command.getSessionId());
            if (session.isPresent() && session.get().getStatus() == SessionStatus.CANCELLED) {
                jobRepository.cancelOpenRetriesForSession(command.getSessionId(), effectiveNow);
                return null;
            }
            if (predictionRepository == null) {
                throw new ConflictException("PredictionRepository is required for backfill updates");
            }
            Optional<Prediction> existingOpt = predictionRepository
                    .findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                            command.getSessionId(), modelVersion, command.getWindowStart(), command.getWindowEnd());

            RecordPredictionResult result;
            if (existingOpt.isEmpty()) {
                result = predictionService.recordPrediction(command);
            } else {
                Prediction existing = existingOpt.get();
                boolean updated = false;
                if (existing.getPredictionStatus() != PredictionStatus.REJECTED) {
                    backfillObservability.record(BackfillEvent.SKIPPED_IMMUTABLE,
                            command.getSessionId(), command.getWindowStart(), command.getWindowEnd(),
                            "status=" + existing.getPredictionStatus());
                } else if (existing.getBackfillCount() >= maxBackfillReevaluations) {
                    backfillObservability.record(BackfillEvent.ALREADY_CONSUMED,
                            command.getSessionId(), command.getWindowStart(), command.getWindowEnd(),
                            "backfillCount=" + existing.getBackfillCount());
                } else {
                    SensorQualityInfo sq = command.getSensorQuality();
                    int rowsUpdated = predictionRepository.applyBoundedBackfillUpdate(
                            existing.getId(),
                            command.getPredictedClass() != null ? command.getPredictedClass().name() : null,
                            normalizedConfidence,
                            newStatus.name(),
                            newQuality != null ? newQuality.name() : null,
                            command.getProcessedAt(),
                            command.getProcessingTimeMs(),
                            cleanError,
                            sq != null ? clean(sq.qualityEngineVersion()) : null,
                            sq != null ? clean(sq.overallStatus()) : null,
                            sq != null ? clean(sq.spo2Status()) : null,
                            sq != null ? clean(sq.hrStatus()) : null,
                            sq != null ? SensorQualityInfo.joinReasonCodes(sq.reasonCodes()) : null,
                            sq != null ? clean(sq.summary()) : null,
                            existing.getInputQualityStatus() != null ? existing.getInputQualityStatus().name() : null,
                            existing.getErrorMessage(),
                            effectiveNow,
                            maxBackfillReevaluations
                    );
                    updated = rowsUpdated > 0;
                    if (updated) {
                        if (newStatus == PredictionStatus.REJECTED) {
                            backfillObservability.record(BackfillEvent.REJECTED_BY_QUALITY_ENGINE,
                                    command.getSessionId(), command.getWindowStart(), command.getWindowEnd(),
                                    "quality=" + newQuality + ",reason=" + cleanError);
                        } else {
                            backfillObservability.record(BackfillEvent.COMPLETED,
                                    command.getSessionId(), command.getWindowStart(), command.getWindowEnd(),
                                    "status=" + newStatus + ",class=" + command.getPredictedClass());
                        }
                    } else {
                        backfillObservability.record(BackfillEvent.ALREADY_CONSUMED,
                                command.getSessionId(), command.getWindowStart(), command.getWindowEnd(),
                                "casNoOp");
                    }
                }
                Prediction refreshed = predictionRepository.findById(existing.getId()).orElse(existing);
                result = new RecordPredictionResult(new PredictionResponse(refreshed), updated);
            }

            jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                    command.getSessionId(), modelVersion, command.getWindowStart(), command.getWindowEnd()
            ).ifPresent(job -> {
                if (job.getStatus() == InferenceJobStatus.RETRY_WAIT) {
                    job.markSucceeded(job.getAttemptCount() + 1, clampAfter(effectiveNow, job.getCreatedAt()));
                    jobRepository.save(job);
                }
            });
            return result;
        });
    }

    /**
     * Atomically persists a non-ERROR prediction (COMPLETED, NEEDS_REVIEW, or REJECTED)
     * and updates any existing retry job to SUCCEEDED.
     */
    public RecordPredictionResult recordSuccess(RecordPredictionCommand command) {
        return recordSuccess(command, Instant.now());
    }

    public RecordPredictionResult recordSuccess(RecordPredictionCommand command, Instant now) {
        return transactionTemplate.execute(tx -> {
            Instant effectiveNow = now != null ? now : Instant.now();
            Optional<MonitoringSession> session = sessionRepository.findById(command.getSessionId());
            if (session.isPresent() && session.get().getStatus() == SessionStatus.CANCELLED) {
                jobRepository.cancelOpenRetriesForSession(command.getSessionId(), effectiveNow);
                return null;
            }
            RecordPredictionResult result = predictionService.recordPrediction(command);
            jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                    command.getSessionId(), command.getModelVersion(), command.getWindowStart(), command.getWindowEnd()
            ).ifPresent(job -> {
                if (job.getStatus() == InferenceJobStatus.RETRY_WAIT) {
                    job.markSucceeded(job.getAttemptCount() + 1, clampAfter(effectiveNow, job.getCreatedAt()));
                    jobRepository.save(job);
                }
            });
            return result;
        });
    }

    public InferenceWindowJob recordRetryableFailure(UUID sessionId, String modelVersion,
                                                     Instant windowStart, Instant windowEnd,
                                                     String errorMessage, int processingTimeMs) {
        return recordRetryableFailure(sessionId, modelVersion, windowStart, windowEnd,
                errorMessage, processingTimeMs, Instant.now());
    }

    /**
     * Atomically records a retryable failure: schedules RETRY_WAIT up to maxAttempts,
     * or persists terminal PredictionStatus.ERROR + FAILED_EXHAUSTED when exhausted.
     */
    public InferenceWindowJob recordRetryableFailure(UUID sessionId, String modelVersion,
                                                     Instant windowStart, Instant windowEnd,
                                                     String errorMessage, int processingTimeMs, Instant now) {
        return transactionTemplate.execute(tx -> {
            Instant effectiveNow = now != null ? now : Instant.now();
            Optional<MonitoringSession> session = sessionRepository.findById(sessionId);
            if (session.isPresent() && session.get().getStatus() == SessionStatus.CANCELLED) {
                jobRepository.cancelOpenRetriesForSession(sessionId, effectiveNow);
                return null;
            }

            Optional<InferenceWindowJob> existingOpt = jobRepository
                    .findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(sessionId, modelVersion, windowStart, windowEnd);
            if (existingOpt.isPresent()) {
                InferenceWindowJob existing = existingOpt.get();
                if (existing.getStatus() == InferenceJobStatus.SUCCEEDED
                        || existing.getStatus() == InferenceJobStatus.FAILED_EXHAUSTED
                        || existing.getStatus() == InferenceJobStatus.CANCELLED) {
                    return existing;
                }
            }

            InferenceWindowJob job = existingOpt.orElseGet(() -> new InferenceWindowJob(
                    sessionId, modelVersion, windowStart, windowEnd,
                    InferenceJobStatus.RETRY_WAIT, 0, effectiveNow, errorMessage, effectiveNow));

            Instant safeNow = clampAfter(effectiveNow, job.getCreatedAt());
            int newAttempt = existingOpt.isPresent() ? job.getAttemptCount() + 1 : 1;
            if (newAttempt < maxAttempts) {
                long delaySec = backoffSeconds.get(Math.min(newAttempt - 1, backoffSeconds.size() - 1));
                job.scheduleRetry(newAttempt, safeNow.plusSeconds(delaySec), errorMessage, safeNow);
                return jobRepository.save(job);
            }

            job.markExhausted(newAttempt, errorMessage, safeNow);
            jobRepository.save(job);
            if (job.getJobKind() != InferenceJobKind.BACKFILL) {
                predictionService.recordPrediction(new RecordPredictionCommand(
                        sessionId,
                        modelVersion,
                        windowStart,
                        windowEnd,
                        null,
                        null,
                        PredictionStatus.ERROR,
                        null,
                        safeNow,
                        processingTimeMs,
                        errorMessage
                ));
            }
            return job;
        });
    }

    public InferenceWindowJob recordNonRetryableFailure(UUID sessionId, String modelVersion,
                                                        Instant windowStart, Instant windowEnd,
                                                        String errorMessage, int processingTimeMs) {
        return recordNonRetryableFailure(sessionId, modelVersion, windowStart, windowEnd,
                errorMessage, processingTimeMs, Instant.now());
    }

    /**
     * Atomically records a non-retryable failure (e.g. 400/401/403/422) as terminal ERROR + FAILED_EXHAUSTED.
     */
    public InferenceWindowJob recordNonRetryableFailure(UUID sessionId, String modelVersion,
                                                        Instant windowStart, Instant windowEnd,
                                                        String errorMessage, int processingTimeMs, Instant now) {
        return transactionTemplate.execute(tx -> {
            Instant effectiveNow = now != null ? now : Instant.now();
            Optional<MonitoringSession> session = sessionRepository.findById(sessionId);
            if (session.isPresent() && session.get().getStatus() == SessionStatus.CANCELLED) {
                jobRepository.cancelOpenRetriesForSession(sessionId, effectiveNow);
                return null;
            }

            Optional<InferenceWindowJob> existingOpt = jobRepository
                    .findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(sessionId, modelVersion, windowStart, windowEnd);
            if (existingOpt.isPresent()) {
                InferenceWindowJob existing = existingOpt.get();
                if (existing.getStatus() == InferenceJobStatus.SUCCEEDED
                        || existing.getStatus() == InferenceJobStatus.FAILED_EXHAUSTED
                        || existing.getStatus() == InferenceJobStatus.CANCELLED) {
                    return existing;
                }
            }

            InferenceWindowJob job = existingOpt.orElseGet(() -> new InferenceWindowJob(
                    sessionId, modelVersion, windowStart, windowEnd,
                    InferenceJobStatus.RETRY_WAIT, 0, null, errorMessage, effectiveNow));

            Instant safeNow = clampAfter(effectiveNow, job.getCreatedAt());
            int attempts = existingOpt.isPresent() ? job.getAttemptCount() + 1 : 1;
            job.markExhausted(attempts, errorMessage, safeNow);
            jobRepository.save(job);

            if (job.getJobKind() != InferenceJobKind.BACKFILL) {
                predictionService.recordPrediction(new RecordPredictionCommand(
                        sessionId,
                        modelVersion,
                        windowStart,
                        windowEnd,
                        null,
                        null,
                        PredictionStatus.ERROR,
                        null,
                        safeNow,
                        processingTimeMs,
                        errorMessage
                ));
            }
            return job;
        });
    }

    public int cancelOpenRetries(UUID sessionId) {
        return cancelOpenRetries(sessionId, Instant.now());
    }

    public int cancelOpenRetries(UUID sessionId, Instant now) {
        Integer count = transactionTemplate.execute(tx ->
                jobRepository.cancelOpenRetriesForSession(sessionId, now != null ? now : Instant.now()));
        return count != null ? count : 0;
    }

    private static Instant clampAfter(Instant candidate, Instant floor) {
        return candidate.isBefore(floor) ? floor : candidate;
    }
}
