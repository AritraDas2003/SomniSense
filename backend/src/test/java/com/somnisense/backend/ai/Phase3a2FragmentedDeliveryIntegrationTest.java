package com.somnisense.backend.ai;

import com.jayway.jsonpath.JsonPath;
import com.somnisense.backend.ai.client.AiSidecarClient;
import com.somnisense.backend.ai.config.AiProperties;
import com.somnisense.backend.ai.config.AiSchedulerProperties;
import com.somnisense.backend.ai.service.SlidingWindowScheduler;
import com.somnisense.backend.ai.service.WindowEvaluationService;
import com.somnisense.backend.assignment.entity.DeviceAssignment;
import com.somnisense.backend.assignment.repository.DeviceAssignmentRepository;
import com.somnisense.backend.common.domain.SourceType;
import com.somnisense.backend.dashboard.service.DashboardService;
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.ingestion.dto.IngestReadingItem;
import com.somnisense.backend.ingestion.dto.IngestReadingsRequest;
import com.somnisense.backend.ingestion.dto.IngestionResult;
import com.somnisense.backend.ingestion.service.IngestionService;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.dto.RecordPredictionCommand;
import com.somnisense.backend.prediction.entity.InferenceJobKind;
import com.somnisense.backend.prediction.entity.InferenceJobStatus;
import com.somnisense.backend.prediction.entity.InferenceWindowJob;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.repository.InferenceWindowJobRepository;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.Assessment;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.ChannelSample;
import com.somnisense.backend.prediction.service.BackfillObservability;
import com.somnisense.backend.prediction.service.BackfillObservability.BackfillEvent;
import com.somnisense.backend.prediction.service.InferenceJobService;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.reading.repository.SensorReadingRepository;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import com.somnisense.backend.simulation.service.SimulationLifecycleService;
import com.somnisense.backend.support.TestDatabase;
import com.somnisense.backend.user.entity.Role;
import com.somnisense.backend.user.entity.User;
import com.somnisense.backend.user.repository.UserRepository;
import com.sun.net.httpserver.HttpServer;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 3A.2 comprehensive integration matrix:
 * - Test A: Original 4-batch fragmented failure & gap-compliant 4-batch recovery
 * - Test C: Fragment ordering (sequential, reverse, out-of-order, reconnect, duplicate, SpO2-only, HR-only, partial-null)
 * - Test D: Bounded backfill max age (within 180s, exact 180s boundary, >180s expired)
 * - Test E: Prediction immutability, non-recoverable rejection protection, unresolved out-of-model holdback, SIMULATED isolation
 * - Test F: Synchronized parallel fragmented arrival union race & concurrent scheduling safety
 * - Observability & 1/10/50-session query-count & latency benchmark
 */
@SpringBootTest
@ActiveProfiles("test")
class Phase3a2FragmentedDeliveryIntegrationTest {

    private static final Logger log = LoggerFactory.getLogger(Phase3a2FragmentedDeliveryIntegrationTest.class);
    private static final String AI_KEY = "test-internal-ai-key-0123456789abcdef-0123456789";
    private static final String MODEL_VERSION = "phase7_model_c:1.0.0";

    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PatientRepository patientRepository;
    @Autowired
    private DeviceRepository deviceRepository;
    @Autowired
    private DeviceAssignmentRepository assignmentRepository;
    @Autowired
    private MonitoringSessionRepository sessionRepository;
    @Autowired
    private SensorReadingRepository readingRepository;
    @Autowired
    private PredictionRepository predictionRepository;
    @Autowired
    private InferenceWindowJobRepository jobRepository;
    @Autowired
    private PredictionService predictionService;
    @Autowired
    private InferenceJobService inferenceJobService;
    @Autowired
    private BackfillObservability backfillObservability;
    @Autowired
    private SimulationLifecycleService simulationLifecycleService;
    @Autowired
    private IngestionService ingestionService;
    @Autowired
    private DashboardService dashboardService;
    @Autowired
    private EntityManagerFactory entityManagerFactory;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JsonMapper jsonMapper;

    private record RecordedCall(UUID sessionId, Instant windowStart, Instant windowEnd, int readingCount) {
    }

    private HttpServer server;
    private Function<String, String> handler;
    private final List<RecordedCall> recordedCalls = new CopyOnWriteArrayList<>();
    private SlidingWindowScheduler scheduler;
    private User admin;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        recordedCalls.clear();
        backfillObservability.reset();

        handler = this::canonicalStubResponse;

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/evaluate-window", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            UUID sId = UUID.fromString(JsonPath.read(reqBody, "$.sessionId"));
            Instant wStart = Instant.parse(JsonPath.read(reqBody, "$.windowStart"));
            Instant wEnd = Instant.parse(JsonPath.read(reqBody, "$.windowEnd"));
            List<?> readings = JsonPath.read(reqBody, "$.readings");
            recordedCalls.add(new RecordedCall(sId, wStart, wEnd, readings.size()));

            String reply = handler.apply(reqBody);
            byte[] bytes = reply.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        AiProperties aiProperties = new AiProperties(
                "http://127.0.0.1:" + server.getAddress().getPort(),
                AI_KEY, Duration.ofSeconds(1), Duration.ofSeconds(2), MODEL_VERSION);
        AiSchedulerProperties schedulerProperties = new AiSchedulerProperties();
        schedulerProperties.setEnabled(false);
        schedulerProperties.setGraceLag(Duration.ofSeconds(3));
        schedulerProperties.setPhysicalGraceLag(Duration.ofSeconds(10));
        schedulerProperties.setBackfillMaxAge(Duration.ofSeconds(180));
        schedulerProperties.setMaxBackfillReevaluations(1);
        schedulerProperties.setMaxWindowsPerSession(6);
        schedulerProperties.setWorkerThreads(2);

        AiSidecarClient client = new AiSidecarClient(aiProperties, jsonMapper);
        WindowEvaluationService wes = new WindowEvaluationService(
                sessionRepository, readingRepository, client, predictionService, aiProperties, schedulerProperties);
        scheduler = new SlidingWindowScheduler(
                sessionRepository, predictionRepository, jobRepository,
                inferenceJobService, wes, simulationLifecycleService, aiProperties, schedulerProperties);

        admin = userRepository.save(new User("admin3a2", "admin3a2@test.local",
                passwordEncoder.encode("a-test-password-123"), Role.ADMIN));
    }

    @AfterEach
    void tearDown() {
        if (scheduler != null) {
            scheduler.shutdown();
        }
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void testA_originalFourBatchFailureAndGapCompliantFourBatchRecovery() {
        // Variant 1: exact 0-20s, 20-35s, 35-50s (50/60 but 10s tail gap [50..60) > 5s), 50-60s (60/60)
        Instant startedAt = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession sContiguous = createSession("PT-3A2-A1", "DEV-3A2-A1", "SES-3A2-A1",
                startedAt, SourceType.PHYSICAL);

        ingestRange("DEV-3A2-A1", "SES-3A2-A1", startedAt, 0, 20, "b1", true, true);
        scheduler.tickAt(startedAt.plusSeconds(70));
        Prediction initial = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sContiguous.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        UUID originalId = initial.getId();
        assertThat(initial.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(initial.getBackfillCount()).isEqualTo(0);

        // Batch 2 (20-35s -> 35/60): readiness FALSE, no job, backfillCount stays 0
        ingestRange("DEV-3A2-A1", "SES-3A2-A1", startedAt, 20, 35, "b2", true, true);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sContiguous.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60))).isEmpty();
        assertThat(backfillObservability.getCount(BackfillEvent.NOT_COVERAGE_READY)).isGreaterThanOrEqualTo(1);

        // Batch 3 (35-50s -> 50/60, trailing 10s gap > 5s): STILL NOT READY (avoids wasting backfill on GAP_10S)
        ingestRange("DEV-3A2-A1", "SES-3A2-A1", startedAt, 35, 50, "b3", true, true);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sContiguous.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60))).isEmpty();
        assertThat(predictionRepository.findById(originalId).orElseThrow().getBackfillCount()).isZero();

        // Batch 4 (50-60s -> 60/60, 0s gap): readiness TRUE -> 1 BACKFILL job -> COMPLETED (UUID & provenance intact)
        IngestionResult b4 = ingestRange("DEV-3A2-A1", "SES-3A2-A1", startedAt, 50, 60, "b4", true, true);
        InferenceWindowJob scheduledJob = jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sContiguous.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(scheduledJob.getJobKind()).isEqualTo(InferenceJobKind.BACKFILL);
        assertThat(scheduledJob.getStatus()).isEqualTo(InferenceJobStatus.RETRY_WAIT);

        scheduler.tickAt(b4.getReceivedAt().plusMillis(1));
        Prediction recovered = predictionRepository.findById(originalId).orElseThrow();
        assertThat(recovered.getId()).isEqualTo(originalId);
        assertThat(recovered.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(recovered.getPredictedClass()).isEqualTo(PredictedClass.NORMAL);
        assertThat(recovered.getInputQualityStatus()).isEqualTo(InputQualityStatus.VALID);
        assertThat(recovered.getRevision()).isEqualTo(2);
        assertThat(recovered.getBackfillCount()).isEqualTo(1);
        assertThat(recovered.getInitialInputQualityStatus()).isEqualTo(InputQualityStatus.REJECTED);
        assertThat(recovered.getInitialErrorMessage()).contains("REJECT_INSUFFICIENT_COVERAGE");
        assertThat(recovered.getLastBackfilledAt()).isNotNull();
        assertThat(recovered.getQualityOverallStatus()).isEqualTo("TRUSTWORTHY");

        // Variant 2: gap-compliant 4-batch (0-20s -> 20-35s -> 40-60s [55/60, 5s gap] -> 35-40s after COMPLETED)
        Instant startedAt2 = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession sGapCompliant = createSession("PT-3A2-A2", "DEV-3A2-A2", "SES-3A2-A2",
                startedAt2, SourceType.PHYSICAL);
        ingestRange("DEV-3A2-A2", "SES-3A2-A2", startedAt2, 0, 20, "g1", true, true);
        scheduler.tickAt(startedAt2.plusSeconds(70));

        // Batch 2 (20-35s -> 35/60) stays unscheduled
        ingestRange("DEV-3A2-A2", "SES-3A2-A2", startedAt2, 20, 35, "g2", true, true);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sGapCompliant.getId(), MODEL_VERSION, startedAt2, startedAt2.plusSeconds(60))).isEmpty();

        // Batch 3 (40-60s -> 55/60 with exact 5s gap [35..40)) triggers single BACKFILL -> COMPLETED!
        IngestionResult g3 = ingestRange("DEV-3A2-A2", "SES-3A2-A2", startedAt2, 40, 60, "g3", true, true);
        scheduler.tickAt(g3.getReceivedAt().plusMillis(1));
        Prediction afterG3 = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sGapCompliant.getId(), MODEL_VERSION, startedAt2, startedAt2.plusSeconds(60)).orElseThrow();
        assertThat(afterG3.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(afterG3.getBackfillCount()).isEqualTo(1);
        assertThat(afterG3.getRevision()).isEqualTo(2);

        // Batch 4 (35-40s) arrives AFTER COMPLETED -> prediction MUST NOT be overwritten!
        int callsBeforeG4 = recordedCalls.size();
        ingestRange("DEV-3A2-A2", "SES-3A2-A2", startedAt2, 35, 40, "g4", true, true);
        scheduler.tickAt(Instant.now());
        boolean reEvaluatedW0 = recordedCalls.subList(callsBeforeG4, recordedCalls.size()).stream()
                .anyMatch(c -> c.sessionId().equals(sGapCompliant.getId()) && c.windowEnd().equals(startedAt2.plusSeconds(60)));
        assertThat(reEvaluatedW0).isFalse();
        Prediction afterG4 = predictionRepository.findById(afterG3.getId()).orElseThrow();
        assertThat(afterG4.getRevision()).isEqualTo(2);
        assertThat(afterG4.getBackfillCount()).isEqualTo(1);
        assertThat(predictionRepository.findWindow(sGapCompliant.getId(), Instant.EPOCH, startedAt2.plusSeconds(61),
                PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
    }

    @Test
    void testC_fragmentOrderingDuplicatesChannelOnlyAndPartialNullDeliveries() {
        // Reverse-order + SpO2-only + HR-only + Partial-null + Out-of-order + Duplicate batch
        Instant base = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession s = createSession("PT-3A2-C", "DEV-3A2-C", "SES-3A2-C", base, SourceType.PHYSICAL);

        // Initial 0-15s (SpO2 & HR) -> evaluated REJECTED
        ingestRange("DEV-3A2-C", "SES-3A2-C", base, 0, 15, "c-init", true, true);
        scheduler.tickAt(base.plusSeconds(70));

        // 15-60s SpO2-only (HR null) -> SpO2=60/60, HR=15/60 -> NOT READY!
        ingestRange("DEV-3A2-C", "SES-3A2-C", base, 15, 60, "c-spo2-only", true, false);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60))).isEmpty();

        // Out-of-order HR-only (reversed indices from 59 down to 30, leaving 15-30 missing -> HR=45/60 -> STILL NOT READY!)
        List<IngestReadingItem> reverseHrItems = new ArrayList<>();
        for (int sec = 59; sec >= 30; sec--) {
            reverseHrItems.add(item("c-hr-rev-" + sec, base.plusSeconds(sec), null, "68.00"));
        }
        ingestItems("DEV-3A2-C", "SES-3A2-C", reverseHrItems);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60))).isEmpty();

        // Duplicate batch of 15-60s SpO2-only -> accepted=0, duplicates=45, still NOT READY!
        IngestionResult dupRes = ingestRange("DEV-3A2-C", "SES-3A2-C", base, 15, 60, "c-spo2-only", true, false);
        assertThat(dupRes.getAccepted()).isZero();
        assertThat(dupRes.getDuplicates()).isEqualTo(45);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60))).isEmpty();

        // Delayed reconnect partial-null HR batch filling [15..30) shuffled out of order -> BOTH channels 60/60 -> READY!
        List<IngestReadingItem> missingHr = new ArrayList<>();
        for (int sec = 15; sec < 30; sec++) {
            missingHr.add(item("c-hr-fill-" + sec, base.plusSeconds(sec).plusMillis(250), null, "69.50"));
        }
        Collections.shuffle(missingHr);
        IngestionResult hrFillRes = ingestItems("DEV-3A2-C", "SES-3A2-C", missingHr);
        scheduler.tickAt(hrFillRes.getReceivedAt().plusMillis(1));

        Prediction finalPred = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60)).orElseThrow();
        assertThat(finalPred.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(finalPred.getBackfillCount()).isEqualTo(1);
    }

    @Test
    void testD_backfillAgeBoundariesIncludingExact180sCutoffAndBeyond180sExpiry() {
        // Setup 3 rejected windows:
        // 1) age == 100s (< 180s) -> eligible
        // 2) age == 180s exact cutoff -> eligible (inclusive: windowEnd >= receivedAt - 180s)
        // 3) age == 180s + 1ms (> 180s) -> EXPIRED
        Instant nowAnchor = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        Instant s1Start = nowAnchor.minusSeconds(160); // windowEnd = nowAnchor - 100s (age=100s)
        MonitoringSession s100 = createSession("PT-3A2-D1", "DEV-3A2-D1", "SES-3A2-D1", s1Start, SourceType.PHYSICAL);
        ingestRange("DEV-3A2-D1", "SES-3A2-D1", s1Start, 0, 10, "d1", true, true);
        scheduler.tickAt(s1Start.plusSeconds(70));
        ingestRange("DEV-3A2-D1", "SES-3A2-D1", s1Start, 10, 60, "d1-fill", true, true);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s100.getId(), MODEL_VERSION, s1Start, s1Start.plusSeconds(60))).isPresent();

        // Exact 180s cutoff via deterministic receivedAt = winEnd + 180s vs winEnd + 180s + 1ms
        Instant sExactStart = nowAnchor.minusSeconds(240); // windowEnd = nowAnchor - 180s
        MonitoringSession sExact = createSession("PT-3A2-D2", "DEV-3A2-D2", "SES-3A2-D2", sExactStart, SourceType.PHYSICAL);
        // Evaluate empty window manually as REJECT_EMPTY via PredictionService + insert 60/60 readings in DB without ingestion trigger
        Instant exactWinEnd = sExactStart.plusSeconds(60);
        predictionService.recordPrediction(new RecordPredictionCommand(
                sExact.getId(), MODEL_VERSION, sExactStart, exactWinEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                exactWinEnd.plusSeconds(10), 2, "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY"));
        Instant oldExpireStart = sExactStart.minusSeconds(10); // unrelated older window beyond 180s when at winEnd+180s
        predictionService.recordPrediction(new RecordPredictionCommand(
                sExact.getId(), MODEL_VERSION, oldExpireStart.plusSeconds(10), exactWinEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                exactWinEnd.plusSeconds(10), 2, "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY"));
        // Actually use distinct second window [sExactStart+10, exactWinEnd+10) for +180.001s check
        MonitoringSession sOver = createSession("PT-3A2-D3", "DEV-3A2-D3", "SES-3A2-D3", sExactStart, SourceType.PHYSICAL);
        predictionService.recordPrediction(new RecordPredictionCommand(
                sOver.getId(), MODEL_VERSION, sExactStart, exactWinEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                exactWinEnd.plusSeconds(10), 2, "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY"));

        // Seed 60/60 readings into sExact and sOver directly via JdbcTemplate (simulated persisted readings)
        Device dExact = deviceRepository.findByDeviceCode("DEV-3A2-D2").orElseThrow();
        Device dOver = deviceRepository.findByDeviceCode("DEV-3A2-D3").orElseThrow();
        for (int sec = 0; sec < 60; sec++) {
            insertRawReading(sExact.getId(), dExact.getId(), "dx-" + sec, new BigDecimal("96.00"), new BigDecimal("68.00"),
                    sExactStart.plusSeconds(sec), exactWinEnd.plusSeconds(170));
            insertRawReading(sOver.getId(), dOver.getId(), "do-" + sec, new BigDecimal("96.00"), new BigDecimal("68.00"),
                    sExactStart.plusSeconds(sec), exactWinEnd.plusSeconds(170));
        }

        // At exact 180.000s after exactWinEnd -> STILL ELIGIBLE (1 scheduled)!
        int exactScheduled = inferenceJobService.scheduleBackfillIfEligible(
                sExact.getId(), MODEL_VERSION, sExactStart, exactWinEnd.minusSeconds(1), exactWinEnd.plusSeconds(180));
        assertThat(exactScheduled).isEqualTo(1);

        // At 180s + 1ms after exactWinEnd -> EXPIRED (0 scheduled)!
        int overScheduled = inferenceJobService.scheduleBackfillIfEligible(
                sOver.getId(), MODEL_VERSION, sExactStart, exactWinEnd.minusSeconds(1),
                exactWinEnd.plusSeconds(180).plusMillis(1));
        assertThat(overScheduled).isZero();
        assertThat(backfillObservability.getCount(BackfillEvent.EXPIRED)).isGreaterThanOrEqualTo(1);
    }

    @Test
    void testE_immutableAndNonRecoverableProtectionOutOfModelHoldbackAndSimulatedIsolation() {
        Instant base = Instant.now().minusSeconds(90).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession phy = createSession("PT-3A2-E1", "DEV-3A2-E1", "SES-3A2-E1", base, SourceType.PHYSICAL);
        MonitoringSession sim = createSession("PT-3A2-E2", "DEV-3A2-E2", "SES-3A2-E2", base, SourceType.SIMULATED);

        // 1. Seed non-recoverable rejections on phy: OUT_OF_MODEL_RANGE, EXCESSIVE_SIGNAL_NOISE, NEEDS_REVIEW, ERROR
        Instant wOomStart = base;
        Instant wOomEnd = base.plusSeconds(60);
        predictionService.recordPrediction(new RecordPredictionCommand(
                phy.getId(), MODEL_VERSION, wOomStart, wOomEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                wOomEnd.plusSeconds(10), 4, "SPO2:OUT_OF_MODEL_RANGE"));

        Instant wNoiseStart = base.plusSeconds(10);
        Instant wNoiseEnd = base.plusSeconds(70);
        predictionService.recordPrediction(new RecordPredictionCommand(
                phy.getId(), MODEL_VERSION, wNoiseStart, wNoiseEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                wNoiseEnd.plusSeconds(10), 4, "EXCESSIVE_SIGNAL_NOISE"));

        Instant wReviewStart = base.plusSeconds(20);
        Instant wReviewEnd = base.plusSeconds(80);
        predictionService.recordPrediction(new RecordPredictionCommand(
                phy.getId(), MODEL_VERSION, wReviewStart, wReviewEnd,
                PredictedClass.APNEA_EVENT, new BigDecimal("0.880000"),
                PredictionStatus.NEEDS_REVIEW, InputQualityStatus.VALID,
                wReviewEnd.plusSeconds(10), 4, null));

        Instant wErrStart = base.plusSeconds(30);
        Instant wErrEnd = base.plusSeconds(90);
        predictionService.recordPrediction(new RecordPredictionCommand(
                phy.getId(), MODEL_VERSION, wErrStart, wErrEnd,
                null, null, PredictionStatus.ERROR, null,
                wErrEnd.plusSeconds(10), 4, "DOWN"));

        // 2. Window wRecoverStart [40, 100) rejected as REJECT_EMPTY, then polluted by one SpO2=45% (OUT_OF_MODEL_RANGE)
        Instant wRecStart = base.plusSeconds(40);
        Instant wRecEnd = base.plusSeconds(100);
        Prediction recInit = predictionService.recordPrediction(new RecordPredictionCommand(
                phy.getId(), MODEL_VERSION, wRecStart, wRecEnd,
                null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                wRecEnd.plusSeconds(10), 4, "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY")).getPrediction() != null
                ? predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                phy.getId(), MODEL_VERSION, wRecStart, wRecEnd).orElseThrow()
                : null;
        assertThat(recInit).isNotNull();

        // Ingest full 40..100s where sec 55 has SpO2=45.00 -> wRec must STAY held back (unresolved OUT_OF_MODEL_RANGE),
        // AND wOom/wNoise/wReview/wErr must NOT get any backfill job!
        List<IngestReadingItem> mixed = new ArrayList<>();
        for (int s = 0; s < 100; s++) {
            String spo2 = (s == 55) ? "45.00" : "96.00";
            mixed.add(item("mix-" + s, base.plusSeconds(s), spo2, "68.00"));
        }
        ingestItems("DEV-3A2-E1", "SES-3A2-E1", mixed);
        assertThat(jobRepository.findBySessionIdAndStatus(phy.getId(), InferenceJobStatus.RETRY_WAIT)).isEmpty();
        assertThat(backfillObservability.getCount(BackfillEvent.SKIPPED_IMMUTABLE)).isGreaterThanOrEqualTo(4);
        assertThat(backfillObservability.getCount(BackfillEvent.NOT_COVERAGE_READY)).isGreaterThanOrEqualTo(1);

        // Now send corrected reading for sec 55 (receivedAt later) -> resolves 45% -> 95% -> wRec BECOMES READY and recovers!
        IngestionResult fixed = ingestItems("DEV-3A2-E1", "SES-3A2-E1",
                List.of(item("mix-55-fix", base.plusSeconds(55).plusMillis(200), "95.00", "68.00")));
        assertThat(jobRepository.findBySessionIdAndStatus(phy.getId(), InferenceJobStatus.RETRY_WAIT)).hasSize(1);
        scheduler.tickAt(fixed.getReceivedAt().plusMillis(1));

        Prediction recDone = predictionRepository.findById(recInit.getId()).orElseThrow();
        assertThat(recDone.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(recDone.getBackfillCount()).isEqualTo(1);

        // Non-recoverable & immutable windows remained completely untouched
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                phy.getId(), MODEL_VERSION, wOomStart, wOomEnd).orElseThrow().getBackfillCount()).isZero();
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                phy.getId(), MODEL_VERSION, wNoiseStart, wNoiseEnd).orElseThrow().getBackfillCount()).isZero();
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                phy.getId(), MODEL_VERSION, wReviewStart, wReviewEnd).orElseThrow().getPredictionStatus())
                .isEqualTo(PredictionStatus.NEEDS_REVIEW);
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                phy.getId(), MODEL_VERSION, wErrStart, wErrEnd).orElseThrow().getPredictionStatus())
                .isEqualTo(PredictionStatus.ERROR);

        // 3. SIMULATED session never creates backfill on delayed readings
        ingestRange("DEV-3A2-E2", "SES-3A2-E2", base, 0, 15, "sim-init", true, true);
        scheduler.tickAt(base.plusSeconds(63));
        ingestRange("DEV-3A2-E2", "SES-3A2-E2", base, 15, 60, "sim-late", true, true);
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                sim.getId(), MODEL_VERSION, base, base.plusSeconds(60))).isEmpty();
    }

    @Test
    void testF_synchronizedParallelSplitFragmentsDetectUnionSafelyWithSingleBackfill() throws Exception {
        // Critical concurrency race test:
        // Initial 0-20s -> REJECTED.
        // Thread A ingests 20-40s (40/60 alone -> NOT READY!).
        // Thread B ingests 40-60s (40/60 alone -> NOT READY!) AT THE EXACT SAME TIME!
        // Only their committed UNION is 60/60! Post-commit readiness guarantees the union is detected,
        // 0 readings roll back, strictly 1 BACKFILL job is created, and prediction recovers once.
        Instant base = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession s = createSession("PT-3A2-F", "DEV-3A2-F", "SES-3A2-F", base, SourceType.PHYSICAL);

        ingestRange("DEV-3A2-F", "SES-3A2-F", base, 0, 20, "f-init", true, true);
        scheduler.tickAt(base.plusSeconds(70));
        Prediction initial = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60)).orElseThrow();
        UUID originalId = initial.getId();
        assertThat(initial.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        Future<IngestionResult> fA = pool.submit(() -> {
            ready.countDown();
            go.await(5, TimeUnit.SECONDS);
            return ingestRange("DEV-3A2-F", "SES-3A2-F", base, 20, 40, "f-t1", true, true);
        });
        Future<IngestionResult> fB = pool.submit(() -> {
            ready.countDown();
            go.await(5, TimeUnit.SECONDS);
            return ingestRange("DEV-3A2-F", "SES-3A2-F", base, 40, 60, "f-t2", true, true);
        });
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
        go.countDown();

        IngestionResult resA = fA.get(15, TimeUnit.SECONDS);
        IngestionResult resB = fB.get(15, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        assertThat(resA.getAccepted()).isEqualTo(20);
        assertThat(resB.getAccepted()).isEqualTo(20);
        assertThat(readingRepository.findWindowOrdered(s.getId(), base, base.plusSeconds(60))).hasSize(60);

        InferenceWindowJob job = jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                s.getId(), MODEL_VERSION, base, base.plusSeconds(60)).orElseThrow();
        assertThat(job.getJobKind()).isEqualTo(InferenceJobKind.BACKFILL);
        assertThat(job.getStatus()).isEqualTo(InferenceJobStatus.RETRY_WAIT);

        Instant tickTime = resA.getReceivedAt().isAfter(resB.getReceivedAt()) ? resA.getReceivedAt() : resB.getReceivedAt();
        scheduler.tickAt(tickTime.plusMillis(1));

        Prediction recovered = predictionRepository.findById(originalId).orElseThrow();
        assertThat(recovered.getId()).isEqualTo(originalId);
        assertThat(recovered.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(recovered.getRevision()).isEqualTo(2);
        assertThat(recovered.getBackfillCount()).isEqualTo(1);
        assertThat(backfillObservability.getCount(BackfillEvent.STARTED)).isGreaterThanOrEqualTo(1);
        assertThat(backfillObservability.getCount(BackfillEvent.COMPLETED)).isGreaterThanOrEqualTo(1);

        // Verify REJECTED_BY_QUALITY_ENGINE observability when AI rejects ready backfill
        Instant w2Base = base.plusSeconds(10);
        MonitoringSession sRej = createSession("PT-3A2-REJ", "DEV-3A2-REJ", "SES-3A2-REJ", w2Base, SourceType.PHYSICAL);
        ingestRange("DEV-3A2-REJ", "SES-3A2-REJ", w2Base, 0, 10, "r-init", true, true);
        scheduler.tickAt(w2Base.plusSeconds(70));
        handler = req -> rejectedJson(req, "REJECTED", "EXCESSIVE_SIGNAL_NOISE");
        IngestionResult rFill = ingestRange("DEV-3A2-REJ", "SES-3A2-REJ", w2Base, 10, 60, "r-fill", true, true);
        scheduler.tickAt(rFill.getReceivedAt().plusMillis(1));
        assertThat(backfillObservability.getCount(BackfillEvent.REJECTED_BY_QUALITY_ENGINE)).isGreaterThanOrEqualTo(1);
    }

    @Test
    void measureQueryCountsAndLatencyAcross1And10And50ActiveSessions() {
        SessionFactory sf = entityManagerFactory.unwrap(SessionFactory.class);
        Statistics stats = sf.getStatistics();
        boolean prevStats = stats.isStatisticsEnabled();
        stats.setStatisticsEnabled(true);
        try {
            List<MonitoringSession> activeSessions = new ArrayList<>();
            Instant base = Instant.now().minusSeconds(120).truncatedTo(ChronoUnit.SECONDS);
            StringBuilder report = new StringBuilder();

            for (int targetCount : List.of(1, 10, 50)) {
                while (activeSessions.size() < targetCount) {
                    int idx = activeSessions.size() + 1;
                    MonitoringSession ms = createSession(
                            "PT-PERF-" + idx, "DEV-PERF-" + idx, "SES-PERF-" + idx,
                            base, SourceType.PHYSICAL);
                    // Give each session 1 initial REJECTED window + 60s partial readings [0..20s)
                    ingestRange("DEV-PERF-" + idx, "SES-PERF-" + idx, base, 0, 20, "perf-init", true, true);
                    predictionService.recordPrediction(new RecordPredictionCommand(
                            ms.getId(), MODEL_VERSION, base, base.plusSeconds(60),
                            null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED,
                            base.plusSeconds(70), 4, "SPO2:REJECT_INSUFFICIENT_COVERAGE_33PCT;HR:REJECT_INSUFFICIENT_COVERAGE_33PCT"));
                    activeSessions.add(ms);
                }

                // 1) Measure ingestion + readiness check when batch is NOT yet ready (session 0: +10s [20..30s))
                String tag = "run-" + targetCount;
                stats.clear();
                long t0 = System.nanoTime();
                ingestRange("DEV-PERF-1", "SES-PERF-1", base, 20, 30, tag + "-partial", true, true);
                long partialMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0);
                long partialStmts = stats.getPrepareStatementCount();

                // 2) Measure isolated readiness evaluation latency on 1 REJECTED window (O(1) bounded queries)
                stats.clear();
                long r0 = System.nanoTime();
                inferenceJobService.scheduleBackfillIfEligible(
                        activeSessions.get(0).getId(), MODEL_VERSION,
                        base.plusSeconds(20), base.plusSeconds(29), Instant.now());
                long readinessMicros = TimeUnit.NANOSECONDS.toMicros(System.nanoTime() - r0);
                long readinessStmts = stats.getPrepareStatementCount();

                // 3) Measure DashboardService.getSummary() query budget across 1, 10, 50 active sessions
                stats.clear();
                long d0 = System.nanoTime();
                var summary = dashboardService.getSummary();
                long dashMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - d0);
                long dashStmts = stats.getPrepareStatementCount();

                // Verify bounded query counts regardless of active session count!
                assertThat(summary.summary().activeSessions()).isEqualTo(targetCount);
                assertThat(readinessStmts).isLessThanOrEqualTo(4L);
                assertThat(dashStmts).isLessThanOrEqualTo(12L);

                report.append(String.format(
                        "sessions=%d partialIngestMs=%d partialJpaStmts=%d readinessUs=%d readinessStmts=%d dashMs=%d dashStmts=%d; ",
                        targetCount, partialMs, partialStmts, readinessMicros, readinessStmts, dashMs, dashStmts));
            }
            log.info("PHASE3A2_PERF_BENCHMARK {}", report);
        } finally {
            stats.setStatisticsEnabled(prevStats);
        }
    }

    private String canonicalStubResponse(String reqBody) {
        String sId = JsonPath.read(reqBody, "$.sessionId");
        String wStartStr = JsonPath.read(reqBody, "$.windowStart");
        String wEndStr = JsonPath.read(reqBody, "$.windowEnd");
        Instant wStart = Instant.parse(wStartStr);
        Instant wEnd = Instant.parse(wEndStr);
        List<Map<String, Object>> raw = JsonPath.read(reqBody, "$.readings");
        List<ChannelSample> samples = new ArrayList<>(raw.size());
        for (int i = 0; i < raw.size(); i++) {
            Map<String, Object> m = raw.get(i);
            Object sObj = m.get("spo2");
            Object hObj = m.get("heartRate");
            BigDecimal spo2 = sObj != null ? new BigDecimal(sObj.toString()) : null;
            BigDecimal hr = hObj != null ? new BigDecimal(hObj.toString()) : null;
            Instant measured = Instant.parse(m.get("measuredAt").toString());
            Instant received = m.get("receivedAt") != null ? Instant.parse(m.get("receivedAt").toString()) : measured;
            samples.add(new ChannelSample(new UUID(0L, i), spo2, hr, measured, received));
        }
        Assessment assess = BackfillCoverageReadiness.evaluate(wStart, wEnd, samples);
        if (assess.ready()) {
            return "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                    + "\",\"windowStart\":\"" + wStartStr + "\",\"windowEnd\":\"" + wEndStr
                    + "\",\"predictionStatus\":\"COMPLETED\",\"predictedClass\":\"NORMAL\","
                    + "\"confidenceScore\":0.125000,\"inputQualityStatus\":\"VALID\","
                    + "\"decisionThreshold\":0.50,\"processingTimeMs\":4,\"errorMessage\":null,"
                    + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.0\","
                    + "\"overallStatus\":\"TRUSTWORTHY\",\"modelGateStatus\":\"VALID\","
                    + "\"modelEligible\":true,\"spo2Status\":\"VALID\",\"hrStatus\":\"VALID\","
                    + "\"reasonCodes\":[],\"summary\":\"TRUSTWORTHY\"}}";
        }
        String err = assess.spo2().validBuckets() < 30
                ? "SPO2:REJECT_INSUFFICIENT_COVERAGE_33PCT;HR:REJECT_INSUFFICIENT_COVERAGE_33PCT"
                : "SPO2:SENSITIVITY_ONLY_COVERAGE_58PCT;HR:SENSITIVITY_ONLY_COVERAGE_58PCT";
        InputQualityStatus iq = assess.spo2().validBuckets() < 30 ? InputQualityStatus.REJECTED : InputQualityStatus.DEGRADED;
        String overall = assess.spo2().validBuckets() < 30 ? "INSUFFICIENT_EVIDENCE" : "DEGRADED_UNCERTAIN";
        return "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                + "\",\"windowStart\":\"" + wStartStr + "\",\"windowEnd\":\"" + wEndStr
                + "\",\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,"
                + "\"confidenceScore\":null,\"inputQualityStatus\":\"" + iq.name()
                + "\",\"decisionThreshold\":0.50,\"processingTimeMs\":3,\"errorMessage\":\"" + err + "\","
                + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.0\","
                + "\"overallStatus\":\"" + overall + "\",\"modelGateStatus\":\"" + iq.name()
                + "\",\"modelEligible\":false,\"spo2Status\":\"INSUFFICIENT\",\"hrStatus\":\"INSUFFICIENT\","
                + "\"reasonCodes\":[\"" + err + "\"],\"summary\":\"" + err + "\"}}";
    }

    private static String rejectedJson(String reqBody, String iq, String err) {
        String sId = JsonPath.read(reqBody, "$.sessionId");
        String wStart = JsonPath.read(reqBody, "$.windowStart");
        String wEnd = JsonPath.read(reqBody, "$.windowEnd");
        return "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                + "\",\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,"
                + "\"confidenceScore\":null,\"inputQualityStatus\":\"" + iq
                + "\",\"decisionThreshold\":0.50,\"processingTimeMs\":3,\"errorMessage\":\"" + err + "\","
                + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.0\","
                + "\"overallStatus\":\"SENSOR_INTEGRITY_FAILURE\",\"modelGateStatus\":\"REJECTED\","
                + "\"modelEligible\":false,\"spo2Status\":\"VALID\",\"hrStatus\":\"VALID\","
                + "\"reasonCodes\":[\"" + err + "\"],\"summary\":\"" + err + "\"}}";
    }

    private MonitoringSession createSession(String patientCode, String deviceCode, String sessionCode,
                                            Instant startedAt, SourceType sourceType) {
        UUID by = admin.getId();
        Patient p = patientRepository.save(new Patient(patientCode, "Patient " + patientCode,
                null, null, null, sourceType, by));
        Device d = deviceRepository.save(new Device(deviceCode, sourceType, null, null, by));
        DeviceAssignment da = assignmentRepository.save(new DeviceAssignment(d.getId(), p.getId(), by));
        return sessionRepository.save(new MonitoringSession(sessionCode, p.getId(), da.getId(), by, startedAt));
    }

    private IngestionResult ingestRange(String deviceCode, String sessionCode, Instant base,
                                        int fromSec, int toSec, String tag,
                                        boolean includeSpo2, boolean includeHr) {
        List<IngestReadingItem> items = new ArrayList<>();
        for (int s = fromSec; s < toSec; s++) {
            items.add(item(deviceCode + "-" + tag + "-" + s, base.plusSeconds(s),
                    includeSpo2 ? "96.00" : null,
                    includeHr ? "68.00" : null));
        }
        return ingestItems(deviceCode, sessionCode, items);
    }

    private IngestionResult ingestItems(String deviceCode, String sessionCode, List<IngestReadingItem> items) {
        IngestReadingsRequest req = new IngestReadingsRequest();
        req.setDeviceCode(deviceCode);
        req.setSessionCode(sessionCode);
        req.setReadings(items);
        return ingestionService.ingest(req);
    }

    private static IngestReadingItem item(String key, Instant measuredAt, String spo2, String hr) {
        IngestReadingItem it = new IngestReadingItem();
        it.setReadingKey(key);
        it.setMeasuredAt(measuredAt);
        it.setSpo2(spo2 != null ? new BigDecimal(spo2) : null);
        it.setHeartRate(hr != null ? new BigDecimal(hr) : null);
        return it;
    }

    private void insertRawReading(UUID sessionId, UUID deviceId, String key, BigDecimal spo2, BigDecimal hr,
                                  Instant measuredAt, Instant receivedAt) {
        jdbcTemplate.update(
                "INSERT INTO sensor_readings (id, session_id, device_id, reading_key, spo2, heart_rate, "
                        + "signal_quality, measured_at, received_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)",
                UUID.randomUUID(), sessionId, deviceId, key, spo2, hr,
                java.sql.Timestamp.from(measuredAt), java.sql.Timestamp.from(receivedAt));
    }
}
