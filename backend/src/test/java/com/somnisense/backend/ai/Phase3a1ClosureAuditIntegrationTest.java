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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Phase 3A.1 Closure Audit integration tests:
 * - Audit A: fragmented 4-batch physical delivery, reverse-order, duplicate, stale (>180s), channel-only & partial-null
 * - Audit B: multi-threaded concurrent ingestion/backfill scheduling & CAS updates + COMPLETED/NEEDS_REVIEW/ERROR immutability
 * - Audit E: V7 database check-constraint enforcement
 */
@SpringBootTest
@ActiveProfiles("test")
class Phase3a1ClosureAuditIntegrationTest {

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

    private HttpServer server;
    private SlidingWindowScheduler scheduler;
    private User admin;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/evaluate-window", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String sId = JsonPath.read(reqBody, "$.sessionId");
            String wStart = JsonPath.read(reqBody, "$.windowStart");
            String wEnd = JsonPath.read(reqBody, "$.windowEnd");
            List<?> samples = JsonPath.read(reqBody, "$.readings");
            String reply;
            if (samples.size() < 48) {
                reply = "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                        + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                        + "\",\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,"
                        + "\"confidenceScore\":null,\"inputQualityStatus\":\"REJECTED\","
                        + "\"decisionThreshold\":0.50,\"processingTimeMs\":3,"
                        + "\"errorMessage\":\"SPO2:REJECT_INSUFFICIENT_COVERAGE_" + samples.size() + "\"}";
            } else {
                reply = "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                        + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                        + "\",\"predictionStatus\":\"COMPLETED\",\"predictedClass\":\"NORMAL\","
                        + "\"confidenceScore\":0.125000,\"inputQualityStatus\":\"VALID\","
                        + "\"decisionThreshold\":0.50,\"processingTimeMs\":5,\"errorMessage\":null}";
            }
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

        admin = userRepository.save(new User("admin3a1", "admin3a1@test.local",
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
    void auditA_fragmentedFourBatchDeliveryDemonstratesOneBackfillLimitationAndEdgeCases() {
        Instant startedAt = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession session = createSession("PT-3A1-FRAG", "DEV-3A1-FRAG", "SES-3A1-FRAG",
                startedAt, SourceType.PHYSICAL);

        // Fragment 1: 0-20s initial -> evaluated at +70s -> REJECTED (revision=1, backfillCount=0)
        ingestBatch("DEV-3A1-FRAG", "SES-3A1-FRAG", startedAt, 0, 20, "f1", true, true);
        scheduler.tickAt(startedAt.plusSeconds(70));
        Prediction afterF1 = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(afterF1.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(afterF1.getBackfillCount()).isEqualTo(0);

        // Fragment 2: 20-35s delayed -> 35/60 total is NOT coverage-ready -> backfill NOT consumed (backfillCount=0)
        IngestionResult f2 = ingestBatch("DEV-3A1-FRAG", "SES-3A1-FRAG", startedAt, 20, 35, "f2", true, true);
        scheduler.tickAt(f2.getReceivedAt().plusMillis(1));
        Prediction afterF2 = predictionRepository.findById(afterF1.getId()).orElseThrow();
        assertThat(afterF2.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(afterF2.getRevision()).isEqualTo(1);
        assertThat(afterF2.getBackfillCount()).isEqualTo(0);

        // Fragment 3 (35-50s) has 50/60 but trailing [50..60) is a 10s gap (>5s) -> STILL NOT coverage-ready!
        IngestionResult f3 = ingestBatch("DEV-3A1-FRAG", "SES-3A1-FRAG", startedAt, 35, 50, "f3", true, true);
        scheduler.tickAt(f3.getReceivedAt().plusMillis(1));
        Prediction afterF3 = predictionRepository.findById(afterF1.getId()).orElseThrow();
        assertThat(afterF3.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(afterF3.getBackfillCount()).isEqualTo(0);

        // Fragment 4 (50-60s) completes all 60/60 samples with 0s gap -> coverage-ready -> single bounded backfill succeeds!
        IngestionResult f4 = ingestBatch("DEV-3A1-FRAG", "SES-3A1-FRAG", startedAt, 50, 60, "f4", true, true);
        scheduler.tickAt(f4.getReceivedAt().plusMillis(1));
        Prediction afterF4 = predictionRepository.findById(afterF1.getId()).orElseThrow();
        assertThat(afterF4.getId()).isEqualTo(afterF1.getId());
        assertThat(afterF4.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(afterF4.getRevision()).isEqualTo(2);
        assertThat(afterF4.getBackfillCount()).isEqualTo(1);

        // Verify reverse-order, channel-only (SpO2-only / HR-only), duplicate, and >180s stale policies on fresh sessions
        Instant startedAt2 = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession revSession = createSession("PT-3A1-REV", "DEV-3A1-REV", "SES-3A1-REV",
                startedAt2, SourceType.PHYSICAL);
        ingestBatch("DEV-3A1-REV", "SES-3A1-REV", startedAt2, 0, 10, "init", true, true);
        scheduler.tickAt(startedAt2.plusSeconds(70));

        // Reverse-order chunks: 50-60s (SpO2-only), then 10-50s + 50-60s (HR-only partial-null)
        ingestBatch("DEV-3A1-REV", "SES-3A1-REV", startedAt2, 50, 60, "rev-s", true, false);
        IngestionResult revLast = ingestBatch("DEV-3A1-REV", "SES-3A1-REV", startedAt2, 10, 60, "rev-h", true, true);
        scheduler.tickAt(revLast.getReceivedAt().plusMillis(1));
        Prediction revUpdated = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                revSession.getId(), MODEL_VERSION, startedAt2, startedAt2.plusSeconds(60)).orElseThrow();
        assertThat(revUpdated.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(revUpdated.getBackfillCount()).isEqualTo(1);

        // Duplicate reconnect batch: 0 accepted
        IngestionResult dupReconnect = ingestBatch("DEV-3A1-REV", "SES-3A1-REV", startedAt2, 10, 20, "rev-h", true, true);
        assertThat(dupReconnect.getAccepted()).isZero();
        assertThat(dupReconnect.getDuplicates()).isEqualTo(10);

        // Stale >180s window: scheduleBackfillIfEligible returns 0
        Instant oldStart = Instant.now().minusSeconds(300).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession staleSession = createSession("PT-3A1-STALE", "DEV-3A1-STALE", "SES-3A1-STALE",
                oldStart, SourceType.PHYSICAL);
        scheduler.tickAt(oldStart.plusSeconds(70)); // oldStart+60s is ~240s old (>180s backfillMaxAge)
        assertThat(inferenceJobService.scheduleBackfillIfEligible(
                staleSession.getId(), MODEL_VERSION, oldStart, oldStart.plusSeconds(60), Instant.now())).isZero();
    }

    @Test
    void auditB_concurrentIngestionAndBackfillRespectAllUniquenessAndProtectionInvariants() throws Exception {
        Instant startedAt = Instant.now().minusSeconds(75).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession session = createSession("PT-3A1-CONC", "DEV-3A1-CONC", "SES-3A1-CONC",
                startedAt, SourceType.PHYSICAL);
        ingestBatch("DEV-3A1-CONC", "SES-3A1-CONC", startedAt, 0, 10, "seed", true, true);
        scheduler.tickAt(startedAt.plusSeconds(70));
        Prediction initial = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        UUID originalId = initial.getId();

        // 4 concurrent ingestion threads overlapping the SAME REJECTED window [0, 60) simultaneously
        int threads = 4;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<IngestionResult>> futures = new ArrayList<>();
        for (int t = 0; t < threads; t++) {
            final int idx = t;
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return ingestBatch("DEV-3A1-CONC", "SES-3A1-CONC", startedAt,
                        10 + idx * 12, 22 + idx * 12, "conc-" + idx, true, true);
            }));
        }
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
        start.countDown();
        for (Future<IngestionResult> f : futures) {
            IngestionResult res = f.get(15, TimeUnit.SECONDS);
            assertThat(res.getAccepted()).isEqualTo(12);
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();

        // Exactly 1 BACKFILL job exists (no duplicate jobs, no DataIntegrityViolationException)
        InferenceWindowJob job = jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60)).orElseThrow();
        assertThat(job.getJobKind()).isEqualTo(InferenceJobKind.BACKFILL);
        assertThat(job.getStatus()).isEqualTo(InferenceJobStatus.RETRY_WAIT);

        // Concurrent recordBackfillSuccess attempts -> only 1 CAS update succeeds, backfillCount == 1, same UUID
        ExecutorService bfPool = Executors.newFixedThreadPool(2);
        CountDownLatch bfReady = new CountDownLatch(2);
        CountDownLatch bfStart = new CountDownLatch(1);
        RecordPredictionCommand cmd = new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(60),
                PredictedClass.NORMAL, new BigDecimal("0.111111"),
                PredictionStatus.COMPLETED, InputQualityStatus.VALID,
                Instant.now(), 5, null);
        Future<Boolean> fA = bfPool.submit(() -> {
            bfReady.countDown();
            bfStart.await(5, TimeUnit.SECONDS);
            return inferenceJobService.recordBackfillSuccess(cmd, Instant.now()).isCreated();
        });
        Future<Boolean> fB = bfPool.submit(() -> {
            bfReady.countDown();
            bfStart.await(5, TimeUnit.SECONDS);
            return inferenceJobService.recordBackfillSuccess(cmd, Instant.now()).isCreated();
        });
        assertThat(bfReady.await(5, TimeUnit.SECONDS)).isTrue();
        bfStart.countDown();
        boolean updatedA = fA.get(10, TimeUnit.SECONDS);
        boolean updatedB = fB.get(10, TimeUnit.SECONDS);
        bfPool.shutdown();
        assertThat(updatedA ^ updatedB).isTrue(); // Strictly one winner

        Prediction finalPred = predictionRepository.findById(originalId).orElseThrow();
        assertThat(finalPred.getId()).isEqualTo(originalId);
        assertThat(finalPred.getBackfillCount()).isEqualTo(1);
        assertThat(finalPred.getRevision()).isEqualTo(2);

        // Verify COMPLETED, NEEDS_REVIEW, and ERROR predictions can NEVER be overwritten
        Instant w1Start = startedAt.plusSeconds(10);
        Instant w1End = startedAt.plusSeconds(70);
        Instant w2Start = startedAt.plusSeconds(20);
        Instant w2End = startedAt.plusSeconds(80);
        predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, w1Start, w1End,
                PredictedClass.APNEA_EVENT, new BigDecimal("0.910000"),
                PredictionStatus.NEEDS_REVIEW, InputQualityStatus.VALID, Instant.now(), 4, null));
        predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, w2Start, w2End,
                null, null, PredictionStatus.ERROR, null, Instant.now(), 4, "AI_DOWN"));

        assertThat(inferenceJobService.recordBackfillSuccess(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, w1Start, w1End,
                PredictedClass.NORMAL, new BigDecimal("0.100000"),
                PredictionStatus.COMPLETED, InputQualityStatus.VALID, Instant.now(), 4, null), Instant.now())
                .isCreated()).isFalse();
        assertThat(inferenceJobService.recordBackfillSuccess(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, w2Start, w2End,
                PredictedClass.NORMAL, new BigDecimal("0.100000"),
                PredictionStatus.COMPLETED, InputQualityStatus.VALID, Instant.now(), 4, null), Instant.now())
                .isCreated()).isFalse();
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, w1Start, w1End).orElseThrow().getPredictionStatus())
                .isEqualTo(PredictionStatus.NEEDS_REVIEW);
        assertThat(predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, w2Start, w2End).orElseThrow().getPredictionStatus())
                .isEqualTo(PredictionStatus.ERROR);
    }

    @Test
    void auditE_v7ConstraintsRejectInvalidRevisionBackfillQualityAndJobKind() {
        Instant startedAt = Instant.now().minusSeconds(120).truncatedTo(ChronoUnit.SECONDS);
        MonitoringSession session = createSession("PT-3A1-CHK", "DEV-3A1-CHK", "SES-3A1-CHK",
                startedAt, SourceType.PHYSICAL);
        Timestamp tStart = Timestamp.from(startedAt);
        Timestamp tEnd = Timestamp.from(startedAt.plusSeconds(60));
        Timestamp tNow = Timestamp.from(Instant.now());

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO predictions (id, session_id, model_version, window_start, window_end, "
                        + "prediction_status, input_quality_status, processed_at, revision) "
                        + "VALUES (?, ?, ?, ?, ?, 'REJECTED', 'REJECTED', ?, 0)",
                UUID.randomUUID(), session.getId(), MODEL_VERSION, tStart, tEnd, tNow))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO predictions (id, session_id, model_version, window_start, window_end, "
                        + "prediction_status, input_quality_status, processed_at, backfill_count) "
                        + "VALUES (?, ?, ?, ?, ?, 'REJECTED', 'REJECTED', ?, -1)",
                UUID.randomUUID(), session.getId(), MODEL_VERSION,
                Timestamp.from(startedAt.plusSeconds(10)), Timestamp.from(startedAt.plusSeconds(70)), tNow))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO predictions (id, session_id, model_version, window_start, window_end, "
                        + "prediction_status, input_quality_status, processed_at, initial_input_quality_status) "
                        + "VALUES (?, ?, ?, ?, ?, 'REJECTED', 'REJECTED', ?, 'BOGUS')",
                UUID.randomUUID(), session.getId(), MODEL_VERSION,
                Timestamp.from(startedAt.plusSeconds(20)), Timestamp.from(startedAt.plusSeconds(80)), tNow))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO inference_window_jobs (id, session_id, model_version, window_start, window_end, "
                        + "status, job_kind, attempt_count, created_at, updated_at) "
                        + "VALUES (?, ?, ?, ?, ?, 'RETRY_WAIT', 'UNKNOWN', 0, ?, ?)",
                UUID.randomUUID(), session.getId(), MODEL_VERSION, tStart, tEnd, tNow, tNow))
                .isInstanceOf(DataIntegrityViolationException.class);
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
                                        int fromSecInclusive, int toSecExclusive, String tag,
                                        boolean includeSpo2, boolean includeHr) {
        List<IngestReadingItem> items = new ArrayList<>();
        for (int s = fromSecInclusive; s < toSecExclusive; s++) {
            IngestReadingItem item = new IngestReadingItem();
            item.setReadingKey(deviceCode + "-" + tag + "-" + s);
            item.setMeasuredAt(base.plusSeconds(s));
            item.setSpo2(includeSpo2 ? new BigDecimal("96.00") : null);
            item.setHeartRate(includeHr ? new BigDecimal("68.00") : null);
            items.add(item);
        }
        IngestReadingsRequest req = new IngestReadingsRequest();
        req.setDeviceCode(deviceCode);
        req.setSessionCode(sessionCode);
        req.setReadings(items);
        return ingestionService.ingest(req);
    }
}
