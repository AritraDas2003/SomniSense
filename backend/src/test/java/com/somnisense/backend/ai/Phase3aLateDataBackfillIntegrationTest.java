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
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.ingestion.dto.IngestReadingItem;
import com.somnisense.backend.ingestion.dto.IngestReadingsRequest;
import com.somnisense.backend.ingestion.dto.IngestionResult;
import com.somnisense.backend.ingestion.service.IngestionService;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.entity.InferenceJobKind;
import com.somnisense.backend.prediction.entity.InferenceJobStatus;
import com.somnisense.backend.prediction.entity.InferenceWindowJob;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.repository.InferenceWindowJobRepository;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.InferenceJobService;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.reading.entity.SensorReading;
import com.somnisense.backend.reading.repository.SensorReadingRepository;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import com.somnisense.backend.simulation.service.SimulationLifecycleService;
import com.somnisense.backend.support.TestDatabase;
import com.somnisense.backend.user.entity.Role;
import com.somnisense.backend.user.entity.User;
import com.somnisense.backend.user.repository.UserRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 3A integration tests for source-aware grace lag (SIMULATED vs PHYSICAL),
 * 15-second delayed physical batches, bounded single backfill re-evaluation, zero duplicate
 * predictions, COMPLETED prediction immutability, and exhausted backfill safety.
 */
@SpringBootTest
@ActiveProfiles("test")
class Phase3aLateDataBackfillIntegrationTest {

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
    private SimulationLifecycleService simulationLifecycleService;
    @Autowired
    private IngestionService ingestionService;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JsonMapper jsonMapper;

    private record StubReply(int status, String body) {
    }

    private record RecordedRequest(UUID sessionId, String windowStart, String windowEnd, int sampleCount) {
    }

    private HttpServer server;
    private Function<String, StubReply> handler;
    private final List<RecordedRequest> recordedCalls = new CopyOnWriteArrayList<>();

    private User admin;
    private SlidingWindowScheduler scheduler;
    private AiSchedulerProperties schedulerProperties;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        recordedCalls.clear();
        handler = req -> {
            List<?> samples = JsonPath.read(req, "$.readings");
            if (samples.size() < 48) {
                return new StubReply(200, rejectedResponse(req, "REJECTED",
                        "SPO2:REJECT_INSUFFICIENT_COVERAGE_33PCT;HR:REJECT_INSUFFICIENT_COVERAGE_33PCT"));
            }
            return new StubReply(200, completedNormalResponse(req));
        };

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/evaluate-window", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            UUID sId = UUID.fromString(JsonPath.read(reqBody, "$.sessionId"));
            String wStart = JsonPath.read(reqBody, "$.windowStart");
            String wEnd = JsonPath.read(reqBody, "$.windowEnd");
            List<?> samples = JsonPath.read(reqBody, "$.readings");
            recordedCalls.add(new RecordedRequest(sId, wStart, wEnd, samples.size()));

            StubReply reply = handler.apply(reqBody);
            byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(reply.status(), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        AiProperties aiProperties = new AiProperties(
                "http://127.0.0.1:" + server.getAddress().getPort(),
                AI_KEY,
                Duration.ofSeconds(1),
                Duration.ofSeconds(2),
                MODEL_VERSION
        );
        schedulerProperties = new AiSchedulerProperties();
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

        admin = userRepository.save(new User("admin3a", "admin3a@test.local",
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
    void physicalSessionUses10sGraceLagWhileSimulatedUses3sGraceLag() {
        Instant startedAt = Instant.now().minusSeconds(120).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession physical = createSession("PT-3A-PHY", "DEV-3A-PHY", "SES-3A-PHY",
                startedAt, SourceType.PHYSICAL);
        MonitoringSession simulated = createSession("PT-3A-SIM", "DEV-3A-SIM", "SES-3A-SIM",
                startedAt, SourceType.SIMULATED);

        // At +63s: SIMULATED (3s lag) evaluates [0, 60), PHYSICAL (10s lag) waits until +70s
        scheduler.tickAt(startedAt.plusSeconds(63));
        assertThat(predictionRepository.findWindow(simulated.getId(), Instant.EPOCH, startedAt.plusSeconds(300),
                PageRequest.of(0, 10)).getContent()).hasSize(1);
        assertThat(predictionRepository.findWindow(physical.getId(), Instant.EPOCH, startedAt.plusSeconds(300),
                PageRequest.of(0, 10)).getContent()).isEmpty();

        // At +70s: PHYSICAL [0, 60) now reaches 10s grace cutoff and evaluates
        scheduler.tickAt(startedAt.plusSeconds(70));
        assertThat(predictionRepository.findWindow(physical.getId(), Instant.EPOCH, startedAt.plusSeconds(300),
                PageRequest.of(0, 10)).getContent()).hasSize(1);
    }

    @Test
    void fifteenSecondDelayedPhysicalBatchBackfillsRejectedWindowOnceWithZeroDuplicates() {
        Instant startedAt = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession session = createSession("PT-3A-BF", "DEV-3A-BF", "SES-3A-BF",
                startedAt, SourceType.PHYSICAL);
        Device device = deviceRepository.findByDeviceCode("DEV-3A-BF").orElseThrow();

        // Initial arrival has only 20s [0..19s]
        ingestBatch("DEV-3A-BF", "SES-3A-BF", startedAt, 0, 20, "init");

        // At +70s, forward evaluation runs [0, 60) and rejects due to insufficient coverage
        scheduler.tickAt(startedAt.plusSeconds(70));
        Prediction initialPred = predictionRepository
                .findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                        session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60))
                .orElseThrow();
        assertThat(initialPred.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(initialPred.getRevision()).isEqualTo(1);
        assertThat(initialPred.getBackfillCount()).isEqualTo(0);

        // Simulated 15-second late batch arrives covering [20s..59s] (receivedAt ~ now)
        IngestionResult lateResult = ingestBatch("DEV-3A-BF", "SES-3A-BF", startedAt, 20, 60, "late15s");
        assertThat(lateResult.getAccepted()).isEqualTo(40);

        InferenceWindowJob backfillJob = jobRepository
                .findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                        session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60))
                .orElseThrow();
        assertThat(backfillJob.getJobKind()).isEqualTo(InferenceJobKind.BACKFILL);
        assertThat(backfillJob.getStatus()).isEqualTo(InferenceJobStatus.RETRY_WAIT);

        // Run backfill tick: all 60 readings present -> transitions single row to COMPLETED
        int callsBefore = recordedCalls.size();
        scheduler.tickAt(Instant.now());
        assertThat(recordedCalls).hasSizeGreaterThan(callsBefore);

        List<Prediction> allForSession = predictionRepository
                .findWindow(session.getId(), Instant.EPOCH, Instant.now().plusSeconds(120), PageRequest.of(0, 50))
                .getContent();
        Prediction updated = allForSession.stream()
                .filter(p -> p.getWindowStart().equals(startedAt) && p.getWindowEnd().equals(startedAt.plusSeconds(60)))
                .findFirst()
                .orElseThrow();

        // Zero duplicate prediction rows for [startedAt, startedAt + 60s)
        assertThat(allForSession.stream()
                .filter(p -> p.getWindowStart().equals(startedAt) && p.getWindowEnd().equals(startedAt.plusSeconds(60)))
                .count()).isEqualTo(1);
        assertThat(updated.getId()).isEqualTo(initialPred.getId());
        assertThat(updated.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(updated.getPredictedClass()).isEqualTo(PredictedClass.NORMAL);
        assertThat(updated.getConfidenceScore()).isEqualByComparingTo("0.125000");
        assertThat(updated.getInputQualityStatus()).isEqualTo(InputQualityStatus.VALID);
        assertThat(updated.getRevision()).isEqualTo(2);
        assertThat(updated.getBackfillCount()).isEqualTo(1);
        assertThat(updated.getInitialInputQualityStatus()).isEqualTo(InputQualityStatus.REJECTED);
        assertThat(updated.getInitialErrorMessage())
                .isEqualTo("SPO2:REJECT_INSUFFICIENT_COVERAGE_33PCT;HR:REJECT_INSUFFICIENT_COVERAGE_33PCT");
        assertThat(updated.getLastBackfilledAt()).isNotNull();

        InferenceWindowJob finishedJob = jobRepository.findById(backfillJob.getId()).orElseThrow();
        assertThat(finishedJob.getStatus()).isEqualTo(InferenceJobStatus.SUCCEEDED);

        // Re-sending previously ingested keys inside COMPLETED window is deduplicated, and even brand-new
        // extra readings arriving for the COMPLETED window must NOT trigger backfill or mutate prediction
        IngestionResult dupIngest = ingestBatch("DEV-3A-BF", "SES-3A-BF", startedAt, 15, 20, "init");
        assertThat(dupIngest.getAccepted()).isZero();
        assertThat(dupIngest.getDuplicates()).isEqualTo(5);
        IngestReadingItem extraSameSecond = new IngestReadingItem();
        extraSameSecond.setReadingKey("late-extra-completed");
        extraSameSecond.setMeasuredAt(startedAt.plusSeconds(10).plusMillis(500));
        extraSameSecond.setSpo2(new BigDecimal("96.00"));
        extraSameSecond.setHeartRate(new BigDecimal("68.00"));
        IngestReadingsRequest extraReq = new IngestReadingsRequest();
        extraReq.setDeviceCode("DEV-3A-BF");
        extraReq.setReadings(List.of(extraSameSecond));
        assertThat(ingestionService.ingest(extraReq).getAccepted()).isEqualTo(1);

        int callsAfterExtra = recordedCalls.size();
        scheduler.tickAt(Instant.now());
        // No backfill re-evaluation occurred for [0, 60)
        boolean reEvaluated0to60 = recordedCalls.subList(callsAfterExtra, recordedCalls.size()).stream()
                .anyMatch(c -> Instant.parse(c.windowStart()).equals(startedAt)
                        && Instant.parse(c.windowEnd()).equals(startedAt.plusSeconds(60)));
        assertThat(reEvaluated0to60).isFalse();
        assertThat(predictionRepository.findById(updated.getId()).orElseThrow().getRevision()).isEqualTo(2);
    }

    @Test
    void enforcesSingleBackfillCapAndNeverBackfillsSimulatedOrUnrelatedWindowsOrOverwritesWithError() {
        Instant startedAt = Instant.now().minusSeconds(74).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession physical = createSession("PT-3A-CAP", "DEV-3A-CAP", "SES-3A-CAP",
                startedAt, SourceType.PHYSICAL);
        MonitoringSession simulated = createSession("PT-3A-NOSIM", "DEV-3A-NOSIM", "SES-3A-NOSIM",
                startedAt, SourceType.SIMULATED);

        // Window 0 [0,60): initial partial -> REJECTED; late data in [0,20) still leaves <48 samples -> still REJECTED after 1st backfill
        ingestBatch("DEV-3A-CAP", "SES-3A-CAP", startedAt, 0, 10, "p1");
        ingestBatch("DEV-3A-NOSIM", "SES-3A-NOSIM", startedAt, 0, 10, "s1");

        // Evaluate only window 0 [0, 60) at +70s
        scheduler.tickAt(startedAt.plusSeconds(70));
        Prediction simPred = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                simulated.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(simPred.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);

        // Late batch on SIMULATED must NOT schedule backfill
        ingestBatch("DEV-3A-NOSIM", "SES-3A-NOSIM", startedAt, 10, 60, "slate");
        assertThat(jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                simulated.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60))).isEmpty();

        // Partial late batch on PHYSICAL (still 20/60, not ready) -> must NOT consume sole backfill yet!
        IngestionResult late1 = ingestBatch("DEV-3A-CAP", "SES-3A-CAP", startedAt, 10, 20, "p-late-1");
        Instant tickAfterLate1 = late1.getReceivedAt().plusMillis(1);
        assertThat(tickAfterLate1).isBefore(startedAt.plusSeconds(80));
        scheduler.tickAt(tickAfterLate1);

        Prediction beforeReady = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(beforeReady.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(beforeReady.getBackfillCount()).isEqualTo(0);
        assertThat(beforeReady.getRevision()).isEqualTo(1);

        // Now complete coverage [20..60) while sidecar rejects (e.g. quality rejection) -> consumes sole backfill once
        handler = req -> new StubReply(200, rejectedResponse(req, "REJECTED", "SPO2:REJECT_GAP_DOMINATED_20S"));
        IngestionResult late2 = ingestBatch("DEV-3A-CAP", "SES-3A-CAP", startedAt, 20, 60, "p-late-2");
        scheduler.tickAt(late2.getReceivedAt().plusMillis(1));

        Prediction afterFirstBackfill = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(afterFirstBackfill.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(afterFirstBackfill.getBackfillCount()).isEqualTo(1);
        assertThat(afterFirstBackfill.getRevision()).isEqualTo(2);

        // Further late arrival inside [0, 60) must NOT trigger a second backfill because maxBackfillReevaluations=1!
        ingestBatch("DEV-3A-CAP", "SES-3A-CAP", startedAt, 15, 20, "p-late-3");
        InferenceWindowJob capJob = jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(capJob.getStatus()).isEqualTo(InferenceJobStatus.SUCCEEDED);

        // Now verify BACKFILL exhaustion NEVER replaces REJECTED with PredictionStatus.ERROR:
        Instant w1Start = startedAt.plusSeconds(10);
        Instant w1End = startedAt.plusSeconds(70);
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, w1Start, w1End)).isEmpty(); // physicalGraceLag=10s waits for +80s

        // Verify V7 schema columns & constraints exist cleanly alongside V1..V7 history
        List<String> jobConstraints = jdbcTemplate.queryForList(
                "SELECT conname FROM pg_constraint WHERE conrelid = 'inference_window_jobs'::regclass ORDER BY conname",
                String.class);
        assertThat(jobConstraints).contains("chk_inference_window_jobs_kind");
        List<String> predConstraints = jdbcTemplate.queryForList(
                "SELECT conname FROM pg_constraint WHERE conrelid = 'predictions'::regclass ORDER BY conname",
                String.class);
        assertThat(predConstraints).contains(
                "chk_predictions_revision_positive",
                "chk_predictions_backfill_count_non_negative",
                "chk_predictions_initial_quality_status");

        // Evaluate w1 [10, 70) at +80s forcing initial REJECTED outcome before backfill failure
        handler = req -> new StubReply(200, rejectedResponse(req, "REJECTED", "SPO2:REJECT_GAP_DOMINATED_20S"));
        scheduler.tickAt(startedAt.plusSeconds(80));
        Prediction w1Rejected = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, w1Start, w1End).orElseThrow();
        assertThat(w1Rejected.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);

        // Ingest late reading overlapping [10, 70) at t+65s, force 400 non-retryable on AI
        handler = req -> new StubReply(400, "{\"code\":\"INVALID_REQUEST\"}");
        IngestionResult w1Late = ingestBatch("DEV-3A-CAP", "SES-3A-CAP", startedAt, 64, 67, "p-w1-late");
        scheduler.tickAt(w1Late.getReceivedAt().plusMillis(1));

        Prediction w1AfterFail = predictionRepository.findById(w1Rejected.getId()).orElseThrow();
        assertThat(w1AfterFail.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED); // preserved, NOT ERROR!
        InferenceWindowJob w1Job = jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                physical.getId(), MODEL_VERSION, w1Start, w1End).orElseThrow();
        assertThat(w1Job.getJobKind()).isEqualTo(InferenceJobKind.BACKFILL);
        assertThat(w1Job.getStatus()).isEqualTo(InferenceJobStatus.FAILED_EXHAUSTED);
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

    private IngestionResult ingestBatch(String deviceCode, String sessionCode, Instant base,
                                        int fromSecInclusive, int toSecExclusive, String tag) {
        List<IngestReadingItem> items = new ArrayList<>();
        for (int s = fromSecInclusive; s < toSecExclusive; s++) {
            IngestReadingItem item = new IngestReadingItem();
            item.setReadingKey(deviceCode + "-" + tag + "-" + s);
            item.setMeasuredAt(base.plusSeconds(s));
            item.setSpo2(new BigDecimal("96.00"));
            item.setHeartRate(new BigDecimal("68.00"));
            items.add(item);
        }
        IngestReadingsRequest req = new IngestReadingsRequest();
        req.setDeviceCode(deviceCode);
        req.setSessionCode(sessionCode);
        req.setReadings(items);
        return ingestionService.ingest(req);
    }

    private static String completedNormalResponse(String reqBody) {
        String sId = JsonPath.read(reqBody, "$.sessionId");
        String wStart = JsonPath.read(reqBody, "$.windowStart");
        String wEnd = JsonPath.read(reqBody, "$.windowEnd");
        return "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                + "\",\"predictionStatus\":\"COMPLETED\",\"predictedClass\":\"NORMAL\","
                + "\"confidenceScore\":0.125000,\"inputQualityStatus\":\"VALID\","
                + "\"decisionThreshold\":0.50,\"processingTimeMs\":8,\"errorMessage\":null}";
    }

    private static String rejectedResponse(String reqBody, String quality, String err) {
        String sId = JsonPath.read(reqBody, "$.sessionId");
        String wStart = JsonPath.read(reqBody, "$.windowStart");
        String wEnd = JsonPath.read(reqBody, "$.windowEnd");
        return "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                + "\",\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,"
                + "\"confidenceScore\":null,\"inputQualityStatus\":\"" + quality
                + "\",\"decisionThreshold\":0.50,\"processingTimeMs\":3,\"errorMessage\":\"" + err + "\"}";
    }
}
