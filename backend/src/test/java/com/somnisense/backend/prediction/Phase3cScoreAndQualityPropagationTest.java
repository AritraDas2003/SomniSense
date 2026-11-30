package com.somnisense.backend.prediction;

import com.jayway.jsonpath.JsonPath;
import com.somnisense.backend.ai.client.AiSidecarClient;
import com.somnisense.backend.ai.config.AiProperties;
import com.somnisense.backend.ai.config.AiSchedulerProperties;
import com.somnisense.backend.ai.service.WindowEvaluationService;
import com.somnisense.backend.assignment.entity.DeviceAssignment;
import com.somnisense.backend.assignment.repository.DeviceAssignmentRepository;
import com.somnisense.backend.common.domain.SourceType;
import com.somnisense.backend.common.exception.InvalidRequestException;
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.prediction.dto.RecordPredictionCommand;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.repository.PredictionRepository;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.reading.entity.SensorReading;
import com.somnisense.backend.reading.repository.SensorReadingRepository;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import com.somnisense.backend.support.LoggedInClient;
import com.somnisense.backend.support.TestDatabase;
import com.somnisense.backend.user.entity.Role;
import com.somnisense.backend.user.entity.User;
import com.somnisense.backend.user.repository.UserRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 3C end-to-end persistence, score-precision boundary, sensor-quality propagation,
 * V8 migration constraint, historical-null, and ADMIN/OPERATOR RBAC tests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class Phase3cScoreAndQualityPropagationTest {

    private static final String PW = "a-test-password-123";
    private static final String MODEL_VERSION = "phase7_model_c:1.0.0";

    @Autowired
    private MockMvc mockMvc;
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
    private PredictionService predictionService;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JsonMapper jsonMapper;

    private User admin;
    private MonitoringSession session;
    private Device device;

    @BeforeEach
    void setUp() {
        TestDatabase.clean(jdbcTemplate);
        admin = userRepository.save(new User("admin3c", "admin3c@test.local",
                passwordEncoder.encode(PW), Role.ADMIN));
        userRepository.save(new User("operator3c", "op3c@test.local",
                passwordEncoder.encode(PW), Role.OPERATOR));
        UUID by = admin.getId();
        Patient patient = patientRepository.save(new Patient(
                "PT-3C-01", "Phase 3C Patient", null, null, null, SourceType.SIMULATED, by));
        device = deviceRepository.save(new Device("DEV-3C-01", SourceType.SIMULATED, null, null, by));
        DeviceAssignment da = assignmentRepository.save(new DeviceAssignment(device.getId(), patient.getId(), by));
        session = sessionRepository.save(new MonitoringSession(
                "SES-3C-01", patient.getId(), da.getId(), by,
                Instant.now().minusSeconds(600).truncatedTo(ChronoUnit.SECONDS)));
    }

    @Test
    void persistsAllTenBoundaryValuesConsistentlyAcrossPostgresAndApi() {
        record BoundarySpec(String raw, PredictedClass cls, PredictionStatus st, String expectedPersisted) {
        }
        List<BoundarySpec> specs = List.of(
                new BoundarySpec("0.4999990", PredictedClass.NORMAL, PredictionStatus.COMPLETED, "0.499999"),
                new BoundarySpec("0.4999994", PredictedClass.NORMAL, PredictionStatus.COMPLETED, "0.499999"),
                new BoundarySpec("0.4999995", PredictedClass.NORMAL, PredictionStatus.COMPLETED, "0.499999"),
                new BoundarySpec("0.4999996", PredictedClass.NORMAL, PredictionStatus.COMPLETED, "0.499999"),
                new BoundarySpec("0.4999999", PredictedClass.NORMAL, PredictionStatus.COMPLETED, "0.499999"),
                new BoundarySpec("0.5000000", PredictedClass.APNEA_EVENT, PredictionStatus.NEEDS_REVIEW, "0.500000"),
                new BoundarySpec("0.5000001", PredictedClass.APNEA_EVENT, PredictionStatus.NEEDS_REVIEW, "0.500000"),
                new BoundarySpec("0.5000004", PredictedClass.APNEA_EVENT, PredictionStatus.NEEDS_REVIEW, "0.500000"),
                new BoundarySpec("0.5000005", PredictedClass.APNEA_EVENT, PredictionStatus.NEEDS_REVIEW, "0.500001"),
                new BoundarySpec("0.5000010", PredictedClass.APNEA_EVENT, PredictionStatus.NEEDS_REVIEW, "0.500001")
        );

        Instant base = session.getStartedAt();
        for (int i = 0; i < specs.size(); i++) {
            BoundarySpec spec = specs.get(i);
            Instant ws = base.plusSeconds(i * 10L);
            Instant we = ws.plusSeconds(60);
            var res = predictionService.recordPrediction(new RecordPredictionCommand(
                    session.getId(), MODEL_VERSION, ws, we,
                    spec.cls(), new BigDecimal(spec.raw()), spec.st(), InputQualityStatus.VALID,
                    we.plusSeconds(1), 5, null));
            PredictionResponse dto = res.getPrediction();
            assertThat(dto.getConfidenceScore()).isEqualByComparingTo(spec.expectedPersisted());
            if (spec.cls() == PredictedClass.NORMAL) {
                assertThat(dto.getConfidenceScore()).isLessThan(new BigDecimal("0.500000"));
            } else {
                assertThat(dto.getConfidenceScore()).isGreaterThanOrEqualTo(new BigDecimal("0.500000"));
            }
        }

        // Contradictory class vs threshold rejected cleanly
        assertThatThrownBy(() -> predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, base.plusSeconds(200), base.plusSeconds(260),
                PredictedClass.NORMAL, new BigDecimal("0.500000"),
                PredictionStatus.COMPLETED, InputQualityStatus.VALID,
                base.plusSeconds(261), 5, null)))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, base.plusSeconds(210), base.plusSeconds(270),
                PredictedClass.APNEA_EVENT, new BigDecimal("0.4999999"),
                PredictionStatus.NEEDS_REVIEW, InputQualityStatus.VALID,
                base.plusSeconds(271), 5, null)))
                .isInstanceOf(InvalidRequestException.class);
    }

    @Test
    void propagatesSensorQualityToPostgresAndRestApiForAdminAndOperatorWhilePreservingHistoricalNulls()
            throws Exception {
        // 1. Historical prediction with NULL Phase 3C columns must return sensorQuality == null (never fabricated)
        Instant histStart = session.getStartedAt();
        Instant histEnd = histStart.plusSeconds(60);
        predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, histStart, histEnd,
                PredictedClass.NORMAL, new BigDecimal("0.100000"),
                PredictionStatus.COMPLETED, InputQualityStatus.VALID,
                histEnd.plusSeconds(1), 4, null));

        // 2. Sidecar response with full Phase 3B sensorQuality payload propagates end-to-end
        Instant sqStart = histStart.plusSeconds(10);
        Instant sqEnd = sqStart.plusSeconds(60);
        readingRepository.save(new SensorReading(session.getId(), device.getId(), "sq-1",
                new BigDecimal("88.00"), new BigDecimal("72.00"), null, sqStart.plusSeconds(5), sqStart.plusSeconds(6)));

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        try {
            server.createContext("/internal/ai/evaluate-window", exchange -> {
                String reply = "{\"sessionId\":\"" + session.getId()
                        + "\",\"modelVersion\":\"" + MODEL_VERSION
                        + "\",\"windowStart\":\"" + sqStart + "\",\"windowEnd\":\"" + sqEnd + "\","
                        + "\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,\"confidenceScore\":null,"
                        + "\"inputQualityStatus\":\"REJECTED\",\"decisionThreshold\":0.50,\"processingTimeMs\":3,"
                        + "\"errorMessage\":\"SPO2_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE\","
                        + "\"sensorQuality\":{\"qualityEngineVersion\":\"phase3b_sqe:1.0.0\","
                        + "\"overallStatus\":\"SENSOR_INTEGRITY_FAILURE\",\"modelGateStatus\":\"REJECTED\","
                        + "\"modelEligible\":false,\"spo2Status\":\"VALID\",\"hrStatus\":\"VALID\","
                        + "\"reasonCodes\":[\"SPO2_FLATLINE_SUSPECTED\",\"JOINT_SIGNAL_FREEZE\"],"
                        + "\"summary\":\"Sensor-integrity failure detected: SPO2_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE\"}}";
                byte[] bytes = reply.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
                exchange.close();
            });
            server.start();

            AiProperties props = new AiProperties("http://127.0.0.1:" + server.getAddress().getPort(),
                    "test-internal-ai-key-0123456789abcdef-0123456789",
                    Duration.ofSeconds(1), Duration.ofSeconds(2), MODEL_VERSION);
            WindowEvaluationService wes = new WindowEvaluationService(
                    sessionRepository, readingRepository, new AiSidecarClient(props, jsonMapper),
                    predictionService, props, new AiSchedulerProperties());
            wes.evaluateAndPersist(session.getId(), sqStart, sqEnd);
        } finally {
            server.stop(0);
        }

        // Verify both ADMIN and OPERATOR receive exact sensorQuality + null on historical row
        for (String user : List.of("admin3c", "operator3c")) {
            LoggedInClient client = LoggedInClient.login(mockMvc, user, PW);
            String json = mockMvc.perform(client.with(get("/api/v1/sessions/" + session.getId() + "/predictions")))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();

            // Newest-first: index 0 is sqEnd (REJECTED with sensorQuality), index 1 is histEnd (sensorQuality == null)
            assertThat((String) JsonPath.read(json, "$.content[0].sensorQuality.overallStatus"))
                    .isEqualTo("SENSOR_INTEGRITY_FAILURE");
            assertThat((String) JsonPath.read(json, "$.content[0].sensorQuality.qualityEngineVersion"))
                    .isEqualTo("phase3b_sqe:1.0.0");
            assertThat((Boolean) JsonPath.read(json, "$.content[0].sensorQuality.modelEligible")).isFalse();
            List<String> codes = JsonPath.read(json, "$.content[0].sensorQuality.reasonCodes");
            assertThat(codes).containsExactly("SPO2_FLATLINE_SUSPECTED", "JOINT_SIGNAL_FREEZE");
            Object histQuality = JsonPath.read(json, "$.content[1].sensorQuality");
            assertThat(histQuality).isNull();
        }

        // Verify V8 CHECK constraint rejects bogus quality_overall_status
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO predictions (id, session_id, model_version, window_start, window_end, "
                        + "prediction_status, input_quality_status, processed_at, quality_overall_status) "
                        + "VALUES (?, ?, ?, ?, ?, 'REJECTED', 'REJECTED', ?, 'BOGUS_STATUS')",
                UUID.randomUUID(), session.getId(), MODEL_VERSION,
                Timestamp.from(histStart.plusSeconds(30)), Timestamp.from(histStart.plusSeconds(90)),
                Timestamp.from(Instant.now())))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
