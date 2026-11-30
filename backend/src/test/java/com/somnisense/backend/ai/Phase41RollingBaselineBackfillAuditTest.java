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
import com.somnisense.backend.ingestion.service.IngestionService;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.entity.InferenceJobStatus;
import com.somnisense.backend.prediction.entity.InferenceWindowJob;
import com.somnisense.backend.prediction.entity.Prediction;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.repository.InferenceWindowJobRepository;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness;
import com.somnisense.backend.prediction.service.BackfillCoverageReadiness.ChannelSample;
import com.somnisense.backend.prediction.service.BackfillObservability;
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
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 4.1 Workstream E (AUD-005): Deterministic integration verification of bounded backfill behavior
 * when late physical telemetry arrives exclusively inside the 300s rolling-baseline context
 * `[windowStart - 300s, windowStart)` vs inside `[windowStart, windowEnd)`.
 */
@SpringBootTest
@ActiveProfiles("test")
class Phase41RollingBaselineBackfillAuditTest {

    private static final String AI_KEY = "test-internal-ai-key-0123456789abcdef-0123456789";
    private static final String MODEL_VERSION = "phase7_model_c:1.0.0";

    @Autowired private UserRepository userRepository;
    @Autowired private PatientRepository patientRepository;
    @Autowired private DeviceRepository deviceRepository;
    @Autowired private DeviceAssignmentRepository assignmentRepository;
    @Autowired private MonitoringSessionRepository sessionRepository;
    @Autowired private SensorReadingRepository readingRepository;
    @Autowired private PredictionRepository predictionRepository;
    @Autowired private InferenceWindowJobRepository jobRepository;
    @Autowired private PredictionService predictionService;
    @Autowired private InferenceJobService inferenceJobService;
    @Autowired private BackfillObservability backfillObservability;
    @Autowired private SimulationLifecycleService simulationLifecycleService;
    @Autowired private IngestionService ingestionService;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JsonMapper jsonMapper;

    private HttpServer server;
    private SlidingWindowScheduler scheduler;
    private User admin;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        backfillObservability.reset();

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/ai/evaluate-window", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String sId = JsonPath.read(reqBody, "$.sessionId");
            Instant wStart = Instant.parse(JsonPath.read(reqBody, "$.windowStart"));
            Instant wEnd = Instant.parse(JsonPath.read(reqBody, "$.windowEnd"));
            List<Map<String, Object>> raw = JsonPath.read(reqBody, "$.readings");
            List<ChannelSample> samples = new ArrayList<>(raw.size());
            for (int i = 0; i < raw.size(); i++) {
                Map<String, Object> m = raw.get(i);
                BigDecimal spo2 = m.get("spo2") != null ? new BigDecimal(m.get("spo2").toString()) : null;
                BigDecimal hr = m.get("heartRate") != null ? new BigDecimal(m.get("heartRate").toString()) : null;
                Instant measured = Instant.parse(m.get("measuredAt").toString());
                Instant received = m.get("receivedAt") != null ? Instant.parse(m.get("receivedAt").toString()) : measured;
                samples.add(new ChannelSample(new UUID(0L, i), spo2, hr, measured, received));
            }
            var assess = BackfillCoverageReadiness.evaluate(wStart, wEnd, samples);
            // Notice: reflects AUD-005 contract -- AI readiness uses [wStart, wEnd) 60s coverage;
            // context sample count [contextStart, wStart) determines only whether baseline is imputed.
            boolean hasFullCtx = samples.stream().filter(s -> s.measuredAt().isBefore(wStart)).count() >= 240;
            String reply;
            if (assess.ready()) {
                String score = hasFullCtx ? "0.210000" : "0.180000";
                reply = "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                        + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                        + "\",\"predictionStatus\":\"COMPLETED\",\"predictedClass\":\"NORMAL\","
                        + "\"confidenceScore\":" + score + ",\"inputQualityStatus\":\"VALID\","
                        + "\"decisionThreshold\":0.50,\"processingTimeMs\":3,\"errorMessage\":null,"
                        + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.1\","
                        + "\"overallStatus\":\"TRUSTWORTHY\",\"modelGateStatus\":\"VALID\","
                        + "\"modelEligible\":true,\"spo2Status\":\"VALID\",\"hrStatus\":\"VALID\","
                        + "\"reasonCodes\":[],\"summary\":\"TRUSTWORTHY\"}}";
            } else {
                reply = "{\"sessionId\":\"" + sId + "\",\"modelVersion\":\"" + MODEL_VERSION
                        + "\",\"windowStart\":\"" + wStart + "\",\"windowEnd\":\"" + wEnd
                        + "\",\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,"
                        + "\"confidenceScore\":null,\"inputQualityStatus\":\"REJECTED\","
                        + "\"decisionThreshold\":0.50,\"processingTimeMs\":2,"
                        + "\"errorMessage\":\"SPO2:REJECT_EMPTY;HR:REJECT_EMPTY\","
                        + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.1\","
                        + "\"overallStatus\":\"INSUFFICIENT_EVIDENCE\",\"modelGateStatus\":\"REJECTED\","
                        + "\"modelEligible\":false,\"spo2Status\":\"EMPTY\",\"hrStatus\":\"EMPTY\","
                        + "\"reasonCodes\":[\"SPO2:REJECT_EMPTY\",\"HR:REJECT_EMPTY\"],\"summary\":\"EMPTY\"}}";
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
        schedulerProperties.setMaxWindowsPerSession(50);
        schedulerProperties.setWorkerThreads(2);

        AiSidecarClient client = new AiSidecarClient(aiProperties, jsonMapper);
        WindowEvaluationService wes = new WindowEvaluationService(
                sessionRepository, readingRepository, client, predictionService, aiProperties, schedulerProperties);
        scheduler = new SlidingWindowScheduler(
                sessionRepository, predictionRepository, jobRepository,
                inferenceJobService, wes, simulationLifecycleService, aiProperties, schedulerProperties);

        admin = userRepository.save(new User("admin41", "admin41@test.local",
                passwordEncoder.encode("a-test-password-123"), Role.ADMIN));
    }

    @AfterEach
    void tearDown() {
        if (scheduler != null) scheduler.shutdown();
        if (server != null) server.stop(0);
    }

    @Test
    void lateContextOnlyArrivalPreservesCompletedImmutabilityAndBoundedBackfillContract() {
        // Session started 400s ago; forward cursor starts with window [300, 360) after gaps or partial start
        Instant startedAt = Instant.now().minusSeconds(400).truncatedTo(ChronoUnit.SECONDS);
        UUID by = admin.getId();
        Patient p = patientRepository.save(new Patient("PT-AUD005", "Patient AUD005",
                null, null, null, SourceType.PHYSICAL, by));
        Device d = deviceRepository.save(new Device("DEV-AUD005", SourceType.PHYSICAL, null, null, by));
        DeviceAssignment da = assignmentRepository.save(new DeviceAssignment(d.getId(), p.getId(), by));
        MonitoringSession session = sessionRepository.save(
                new MonitoringSession("SES-AUD005", p.getId(), da.getId(), by, startedAt));

        // 1. Send clean 60s data for [300, 360), leaving [0, 300) missing initially, plus empty [240, 300)
        // Evaluate [240, 300) (REJECTED: EMPTY) and [300, 360) (COMPLETED with imputed baseline -> 0.180000)
        ingestRange("DEV-AUD005", "SES-AUD005", startedAt, 300, 360, "win");

        // Pre-seed forward cursor outcomes at [240, 300) (REJECTED) and [300, 360) (COMPLETED) via scheduler ticks:
        // Move through earlier windows cleanly or start evaluation at t=startedAt+310 then t=startedAt+370
        scheduler.tickAt(startedAt.plusSeconds(310));
        scheduler.tickAt(startedAt.plusSeconds(370));

        Prediction w240 = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, startedAt.plusSeconds(240), startedAt.plusSeconds(300)).orElseThrow();
        Prediction w300 = predictionRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
                session.getId(), MODEL_VERSION, startedAt.plusSeconds(300), startedAt.plusSeconds(360)).orElseThrow();

        assertThat(w240.getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
        assertThat(w300.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(w300.getConfidenceScore()).isEqualByComparingTo("0.180000");

        // 2. Late batch arrives EXCLUSIVELY in [0, 240) (inside 300s baseline context of [300, 360), OUTSIDE [240, 300) and [300, 360))
        ingestRange("DEV-AUD005", "SES-AUD005", startedAt, 0, 240, "ctx");

        // Overlap query intentionally checks [windowStart, windowEnd) only: neither w240 nor w300 triggers a BACKFILL job,
        // and completed w300 remains strictly immutable!
        List<InferenceWindowJob> retryWaitAfterCtx = jobRepository.findBySessionIdAndStatus(
                session.getId(), InferenceJobStatus.RETRY_WAIT);
        assertThat(retryWaitAfterCtx).noneMatch(j ->
                j.getWindowStart().equals(startedAt.plusSeconds(240))
                        || j.getWindowStart().equals(startedAt.plusSeconds(300)));
        List<Prediction> overlapOnlyCtx = predictionRepository.findOverlappingForBackfillInspection(
                session.getId(), MODEL_VERSION, startedAt, startedAt.plusSeconds(239));
        // Only windows covering [0..239] are inspected -- w240 and w300 are outside 60s overlap
        assertThat(overlapOnlyCtx).noneMatch(pred ->
                pred.getWindowStart().equals(startedAt.plusSeconds(240))
                        || pred.getWindowStart().equals(startedAt.plusSeconds(300)));

        // 3. Now send late batch inside [240, 300): recovers w240 ONCE (REJECTED -> COMPLETED, backfillCount=1, revision=2),
        // while already-COMPLETED downstream window w300 stays immutable (never rewritten even though its 300s context is now full)!
        ingestRange("DEV-AUD005", "SES-AUD005", startedAt, 240, 300, "rec240");
        scheduler.tickAt(Instant.now());

        Prediction w240After = predictionRepository.findById(w240.getId()).orElseThrow();
        Prediction w300After = predictionRepository.findById(w300.getId()).orElseThrow();

        assertThat(w240After.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(w240After.getBackfillCount()).isEqualTo(1);
        assertThat(w240After.getRevision()).isEqualTo(2);

        assertThat(w300After.getPredictionStatus()).isEqualTo(PredictionStatus.COMPLETED);
        assertThat(w300After.getBackfillCount()).isEqualTo(0);
        assertThat(w300After.getRevision()).isEqualTo(1);
        assertThat(w300After.getConfidenceScore()).isEqualByComparingTo("0.180000");
    }

    private void ingestRange(String deviceCode, String sessionCode, Instant base, int fromSec, int toSec, String tag) {
        List<IngestReadingItem> items = new ArrayList<>();
        for (int s = fromSec; s < toSec; s++) {
            IngestReadingItem it = new IngestReadingItem();
            it.setReadingKey(deviceCode + "-" + tag + "-" + s);
            it.setMeasuredAt(base.plusSeconds(s));
            it.setSpo2(new BigDecimal("97.50"));
            it.setHeartRate(new BigDecimal("66.00"));
            items.add(it);
        }
        IngestReadingsRequest req = new IngestReadingsRequest();
        req.setDeviceCode(deviceCode);
        req.setSessionCode(sessionCode);
        req.setReadings(items);
        ingestionService.ingest(req);
    }
}
