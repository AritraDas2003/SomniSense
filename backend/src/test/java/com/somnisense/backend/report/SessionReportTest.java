package com.somnisense.backend.report;

import com.somnisense.backend.assignment.entity.DeviceAssignment;
import com.somnisense.backend.assignment.repository.DeviceAssignmentRepository;
import com.somnisense.backend.common.domain.SourceType;
import com.somnisense.backend.device.entity.Device;
import com.somnisense.backend.device.repository.DeviceRepository;
import com.somnisense.backend.patient.entity.Patient;
import com.somnisense.backend.patient.repository.PatientRepository;
import com.somnisense.backend.prediction.dto.RecordPredictionCommand;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictedClass;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.session.entity.MonitoringSession;
import com.somnisense.backend.session.repository.MonitoringSessionRepository;
import com.somnisense.backend.support.LoggedInClient;
import com.somnisense.backend.support.TestDatabase;
import com.somnisense.backend.user.entity.Role;
import com.somnisense.backend.user.entity.User;
import com.somnisense.backend.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** GET /api/v1/sessions/{id}/report against somnisense_test_db. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SessionReportTest {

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
    private PredictionService predictionService;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    private LoggedInClient operator;
    private UUID operatorId;
    private Device device;
    private MonitoringSession session;
    private MonitoringSession emptySession;
    private Instant t0;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        User adminUser = userRepository.save(new User("admin", "admin@test.local", passwordEncoder.encode(PW), Role.ADMIN));
        User op = userRepository.save(new User("operator1", "op1@test.local", passwordEncoder.encode(PW), Role.OPERATOR));
        operatorId = op.getId();
        operator = LoggedInClient.login(mockMvc, "operator1", PW);

        UUID by = adminUser.getId();
        Patient patient = patientRepository.save(new Patient("PT-REPT0001", "Report Patient", "Rep", null, null, SourceType.SIMULATED, by));
        Patient patient2 = patientRepository.save(new Patient("PT-REPT0002", "Empty Patient", null, null, null, SourceType.SIMULATED, by));
        device = deviceRepository.save(new Device("DEV-REPT1", SourceType.SIMULATED, "Sim model", null, by));
        Device device2 = deviceRepository.save(new Device("DEV-REPT2", SourceType.SIMULATED, null, null, by));
        DeviceAssignment assign = assignmentRepository.save(new DeviceAssignment(device.getId(), patient.getId(), by));
        DeviceAssignment assign2 = assignmentRepository.save(new DeviceAssignment(device2.getId(), patient2.getId(), by));
        t0 = Instant.parse("2026-12-01T10:00:00Z");
        session = sessionRepository.save(new MonitoringSession("SES-REPT-001", patient.getId(), assign.getId(), by, t0));
        emptySession = sessionRepository.save(new MonitoringSession("SES-REPT-002", patient2.getId(), assign2.getId(), by, t0));
    }

    private void reading(int second, String spo2, String heartRate) {
        Instant at = t0.plusSeconds(second);
        jdbcTemplate.update("insert into sensor_readings (id, session_id, device_id, reading_key, spo2, heart_rate, measured_at, received_at) "
                        + "values (?, ?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), session.getId(), device.getId(), "k-" + second,
                spo2 == null ? null : new BigDecimal(spo2), heartRate == null ? null : new BigDecimal(heartRate),
                Timestamp.from(at), Timestamp.from(at.plusSeconds(1)));
    }

    private void prediction(int index, PredictedClass cls, String score, PredictionStatus status, InputQualityStatus quality) {
        Instant start = t0.plusSeconds(10L * index);
        predictionService.recordPrediction(new RecordPredictionCommand(session.getId(), MODEL_VERSION, start,
                start.plusSeconds(60), cls, score == null ? null : new BigDecimal(score), status, quality,
                start.plusSeconds(62), 4, status == PredictionStatus.REJECTED ? "Window rejected" : null));
    }

    @Test
    void reportContainsEverythingStoredForTheSession() throws Exception {
        // Minute 10:00: three readings (one without SpO2). Minute 10:01: one reading without heart rate.
        reading(0, "96.00", "60.00");
        reading(1, "94.00", "64.00");
        reading(2, null, "62.00");
        reading(61, "90.00", null);
        prediction(0, PredictedClass.NORMAL, "0.150000", PredictionStatus.COMPLETED, InputQualityStatus.VALID);
        prediction(1, PredictedClass.APNEA_EVENT, "0.920000", PredictionStatus.NEEDS_REVIEW, InputQualityStatus.VALID);
        prediction(2, null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED);

        mockMvc.perform(operator.with(get("/api/v1/sessions/" + session.getId() + "/report")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.generatedAt").isNotEmpty())
                .andExpect(jsonPath("$.disclaimer").value(org.hamcrest.Matchers.containsString("not a diagnosis")))
                .andExpect(jsonPath("$.session.sessionCode").value("SES-REPT-001"))
                .andExpect(jsonPath("$.patient.patientCode").value("PT-REPT0001"))
                .andExpect(jsonPath("$.patient.fullName").value("Report Patient"))
                .andExpect(jsonPath("$.patient.sourceType").value("SIMULATED"))
                .andExpect(jsonPath("$.device.deviceCode").value("DEV-REPT1"))
                .andExpect(jsonPath("$.device.modelName").value("Sim model"))
                .andExpect(jsonPath("$.simulation").value(nullValue()))
                // readings: every stored reading is counted, missing values are counted separately
                .andExpect(jsonPath("$.readings.totalReadings").value(4))
                .andExpect(jsonPath("$.readings.spo2Readings").value(3))
                .andExpect(jsonPath("$.readings.heartRateReadings").value(3))
                .andExpect(jsonPath("$.readings.spo2.min").value(90.0))
                .andExpect(jsonPath("$.readings.spo2.max").value(96.0))
                .andExpect(jsonPath("$.readings.spo2.average").value(93.33))
                .andExpect(jsonPath("$.readings.heartRate.average").value(62.0))
                .andExpect(jsonPath("$.readings.firstMeasuredAt").value("2026-12-01T10:00:00Z"))
                .andExpect(jsonPath("$.readings.lastMeasuredAt").value("2026-12-01T10:01:01Z"))
                // one-minute series
                .andExpect(jsonPath("$.readingSeries.length()").value(2))
                .andExpect(jsonPath("$.readingSeries[0].minute").value("2026-12-01T10:00:00Z"))
                .andExpect(jsonPath("$.readingSeries[0].readingCount").value(3))
                .andExpect(jsonPath("$.readingSeries[0].spo2Count").value(2))
                .andExpect(jsonPath("$.readingSeries[0].spo2Average").value(95.0))
                .andExpect(jsonPath("$.readingSeries[1].heartRateCount").value(0))
                .andExpect(jsonPath("$.readingSeries[1].heartRateAverage").value(nullValue()))
                .andExpect(jsonPath("$.readingSeriesTruncated").value(false))
                // prediction windows and summary
                .andExpect(jsonPath("$.predictions.length()").value(3))
                .andExpect(jsonPath("$.predictions[0].predictedClass").value("NORMAL"))
                .andExpect(jsonPath("$.predictions[2].predictionStatus").value("REJECTED"))
                .andExpect(jsonPath("$.predictionsTruncated").value(false))
                .andExpect(jsonPath("$.predictionSummary.totalWindows").value(3))
                .andExpect(jsonPath("$.predictionSummary.byStatus.COMPLETED").value(1))
                .andExpect(jsonPath("$.predictionSummary.byStatus.NEEDS_REVIEW").value(1))
                .andExpect(jsonPath("$.predictionSummary.byStatus.REJECTED").value(1))
                .andExpect(jsonPath("$.predictionSummary.byClass.NORMAL").value(1))
                .andExpect(jsonPath("$.predictionSummary.byClass.APNEA_EVENT").value(1))
                .andExpect(jsonPath("$.predictionSummary.reviewPending").value(1))
                .andExpect(jsonPath("$.predictionSummary.reviewed").value(0))
                .andExpect(jsonPath("$.predictionSummary.modelVersions[0]").value(MODEL_VERSION))
                // no contact or medical details, and no date of birth, ever
                .andExpect(jsonPath("$.patient.dateOfBirth").doesNotExist())
                .andExpect(jsonPath("$.patient.contact").doesNotExist())
                .andExpect(jsonPath("$.patient.medicalDetails").doesNotExist());

        // Generating a report is audited, without any report content in the details.
        Integer audits = jdbcTemplate.queryForObject(
                "select count(*) from audit_logs where action = 'SESSION_REPORT_GENERATED' and entity_id = ? and user_id = ?",
                Integer.class, session.getId(), operatorId);
        assertThat(audits).isEqualTo(1);
    }

    @Test
    void reportOfASessionWithoutDataIsEmptyNotZero() throws Exception {
        mockMvc.perform(operator.with(get("/api/v1/sessions/" + emptySession.getId() + "/report")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.readings.totalReadings").value(0))
                .andExpect(jsonPath("$.readings.spo2").value(nullValue()))
                .andExpect(jsonPath("$.readings.heartRate").value(nullValue()))
                .andExpect(jsonPath("$.readings.firstMeasuredAt").value(nullValue()))
                .andExpect(jsonPath("$.readingSeries.length()").value(0))
                .andExpect(jsonPath("$.predictions.length()").value(0))
                .andExpect(jsonPath("$.predictionSummary.totalWindows").value(0))
                .andExpect(jsonPath("$.predictionSummary.firstWindowStart").value(nullValue()));
    }

    @Test
    void unknownSessionIs404AndAnonymousIs401() throws Exception {
        mockMvc.perform(operator.with(get("/api/v1/sessions/" + UUID.randomUUID() + "/report")))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/sessions/" + session.getId() + "/report"))
                .andExpect(status().isUnauthorized());
    }
}
