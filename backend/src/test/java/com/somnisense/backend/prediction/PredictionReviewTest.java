package com.somnisense.backend.prediction;

import com.jayway.jsonpath.JsonPath;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Staff review of model-flagged windows (migration V7) against somnisense_test_db. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PredictionReviewTest {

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

    private LoggedInClient admin;
    private LoggedInClient operator;
    private UUID operatorId;
    private MonitoringSession sessionA;
    private MonitoringSession sessionB;
    private Patient patientA;
    private Instant t0;

    @BeforeEach
    void setUp() throws Exception {
        TestDatabase.clean(jdbcTemplate);
        User adminUser = userRepository.save(new User("admin", "admin@test.local", passwordEncoder.encode(PW), Role.ADMIN));
        User operatorUser = userRepository.save(new User("operator1", "op1@test.local", passwordEncoder.encode(PW), Role.OPERATOR));
        operatorId = operatorUser.getId();
        admin = LoggedInClient.login(mockMvc, "admin", PW);
        operator = LoggedInClient.login(mockMvc, "operator1", PW);

        UUID by = adminUser.getId();
        patientA = patientRepository.save(new Patient("PT-REVW0001", "Review Patient A", "Alias A", null, null, SourceType.SIMULATED, by));
        Patient patientB = patientRepository.save(new Patient("PT-REVW0002", "Review Patient B", null, null, null, SourceType.SIMULATED, by));
        Device deviceA = deviceRepository.save(new Device("DEV-REVW1", SourceType.SIMULATED, null, null, by));
        Device deviceB = deviceRepository.save(new Device("DEV-REVW2", SourceType.SIMULATED, null, null, by));
        DeviceAssignment assignA = assignmentRepository.save(new DeviceAssignment(deviceA.getId(), patientA.getId(), by));
        DeviceAssignment assignB = assignmentRepository.save(new DeviceAssignment(deviceB.getId(), patientB.getId(), by));
        t0 = Instant.parse("2026-12-01T00:00:00Z");
        sessionA = sessionRepository.save(new MonitoringSession("SES-REVW-001", patientA.getId(), assignA.getId(), by, t0));
        sessionB = sessionRepository.save(new MonitoringSession("SES-REVW-002", patientB.getId(), assignB.getId(), by, t0));
    }

    private UUID record(MonitoringSession session, int index, PredictedClass cls, String score, PredictionStatus status,
                        InputQualityStatus quality) {
        Instant start = t0.plusSeconds(10L * index);
        Instant end = start.plusSeconds(60);
        return predictionService.recordPrediction(new RecordPredictionCommand(
                session.getId(), MODEL_VERSION, start, end, cls, score == null ? null : new BigDecimal(score),
                status, quality, end.plusSeconds(2), 5,
                status == PredictionStatus.REJECTED ? "Window rejected" : null)).getPrediction().getId();
    }

    private UUID flagged(MonitoringSession session, int index) {
        return record(session, index, PredictedClass.APNEA_EVENT, "0.910000", PredictionStatus.NEEDS_REVIEW, InputQualityStatus.VALID);
    }

    private UUID normal(MonitoringSession session, int index) {
        return record(session, index, PredictedClass.NORMAL, "0.120000", PredictionStatus.COMPLETED, InputQualityStatus.VALID);
    }

    private String reviewUrl(MonitoringSession session, UUID predictionId) {
        return "/api/v1/sessions/" + session.getId() + "/predictions/" + predictionId + "/review";
    }

    @Test
    void operatorReviewsAFlaggedWindowAndTheModelOutputIsNotChanged() throws Exception {
        UUID id = flagged(sessionA, 0);

        mockMvc.perform(operator.with(post(reviewUrl(sessionA, id)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"  Looked at the trace  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id.toString()))
                .andExpect(jsonPath("$.reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.reviewedBy.id").value(operatorId.toString()))
                .andExpect(jsonPath("$.reviewedBy.username").value("operator1"))
                .andExpect(jsonPath("$.reviewedAt").isNotEmpty())
                .andExpect(jsonPath("$.reviewNote").value("Looked at the trace"))
                .andExpect(jsonPath("$.predictedClass").value("APNEA_EVENT"))
                .andExpect(jsonPath("$.confidenceScore").value(0.91))
                .andExpect(jsonPath("$.predictionStatus").value("NEEDS_REVIEW"));

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "select predicted_class, confidence_score, prediction_status, reviewed_by from predictions where id = ?", id);
        assertThat(row.get("predicted_class")).isEqualTo("APNEA_EVENT");
        assertThat(((BigDecimal) row.get("confidence_score")).doubleValue()).isEqualTo(0.91);
        assertThat(row.get("prediction_status")).isEqualTo("NEEDS_REVIEW");
        assertThat(row.get("reviewed_by")).isEqualTo(operatorId);

        // Audited, and the note (free text) is never copied into the audit details.
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                "select user_id, entity_type, details::text as details from audit_logs where action = 'PREDICTION_REVIEWED' and entity_id = ?", id);
        assertThat(audit.get("user_id")).isEqualTo(operatorId);
        assertThat(audit.get("entity_type")).isEqualTo("PREDICTION");
        assertThat((String) audit.get("details")).doesNotContain("Looked at the trace");
    }

    @Test
    void reviewWorksWithoutABodyAndKeepsTheFirstReviewerWhenRepeated() throws Exception {
        UUID id = flagged(sessionA, 0);

        mockMvc.perform(operator.with(post(reviewUrl(sessionA, id))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.reviewNote").value(nullValue()));

        // A second reviewer repeating the action changes nothing and writes no second audit row.
        mockMvc.perform(admin.with(post(reviewUrl(sessionA, id))).contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"later\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewedBy.username").value("operator1"))
                .andExpect(jsonPath("$.reviewNote").value(nullValue()));
        Integer audits = jdbcTemplate.queryForObject(
                "select count(*) from audit_logs where action = 'PREDICTION_REVIEWED' and entity_id = ?", Integer.class, id);
        assertThat(audits).isEqualTo(1);
    }

    @Test
    void onlyFlaggedWindowsInTheirOwnSessionCanBeReviewed() throws Exception {
        UUID completed = normal(sessionA, 0);
        UUID rejected = record(sessionA, 1, null, null, PredictionStatus.REJECTED, InputQualityStatus.REJECTED);
        UUID flaggedInB = flagged(sessionB, 2);

        mockMvc.perform(operator.with(post(reviewUrl(sessionA, completed))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PREDICTION_NOT_REVIEWABLE"));
        mockMvc.perform(operator.with(post(reviewUrl(sessionA, rejected))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PREDICTION_NOT_REVIEWABLE"));
        // Right prediction, wrong session: it must look like it does not exist.
        mockMvc.perform(operator.with(post(reviewUrl(sessionA, flaggedInB))))
                .andExpect(status().isNotFound());
        mockMvc.perform(operator.with(post(reviewUrl(sessionA, UUID.randomUUID()))))
                .andExpect(status().isNotFound());
    }

    @Test
    void noteLongerThanTheLimitIsRejectedAndUnauthenticatedCallsAreRefused() throws Exception {
        UUID id = flagged(sessionA, 0);
        String longNote = "x".repeat(1001);

        mockMvc.perform(operator.with(post(reviewUrl(sessionA, id)))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"" + longNote + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        // Without a session cookie the CSRF check refuses the write before authentication is even asked.
        mockMvc.perform(post(reviewUrl(sessionA, id))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/prediction-reviews")).andExpect(status().isUnauthorized());
    }

    @Test
    void historyAndLatestShowTheReviewState() throws Exception {
        UUID normalId = normal(sessionA, 0);
        UUID flaggedId = flagged(sessionA, 1);

        mockMvc.perform(operator.with(get("/api/v1/sessions/" + sessionA.getId() + "/predictions")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(flaggedId.toString()))
                .andExpect(jsonPath("$.content[0].reviewStatus").value("PENDING"))
                .andExpect(jsonPath("$.content[1].id").value(normalId.toString()))
                .andExpect(jsonPath("$.content[1].reviewStatus").value("NOT_REQUIRED"))
                .andExpect(jsonPath("$.content[1].reviewedBy").value(nullValue()));

        mockMvc.perform(admin.with(post(reviewUrl(sessionA, flaggedId)))).andExpect(status().isOk());

        mockMvc.perform(operator.with(get("/api/v1/sessions/" + sessionA.getId() + "/predictions/latest")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latest.reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.latest.reviewedBy.username").value("admin"));
    }

    @Test
    void queueListsPendingByDefaultAndSupportsReviewedAllPatientAndPaging() throws Exception {
        UUID a1 = flagged(sessionA, 0);
        UUID a2 = flagged(sessionA, 1);
        UUID b1 = flagged(sessionB, 2);
        normal(sessionA, 3);
        mockMvc.perform(operator.with(post(reviewUrl(sessionA, a1))).contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"ok\"}"))
                .andExpect(status().isOk());

        // Default = PENDING, newest window first, only flagged windows, with patient and session details.
        String pending = mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].predictionId").value(b1.toString()))
                .andExpect(jsonPath("$.content[0].patientCode").value("PT-REVW0002"))
                .andExpect(jsonPath("$.content[0].sessionCode").value("SES-REVW-002"))
                .andExpect(jsonPath("$.content[0].sourceType").value("SIMULATED"))
                .andExpect(jsonPath("$.content[0].reviewStatus").value("PENDING"))
                .andExpect(jsonPath("$.content[1].predictionId").value(a2.toString()))
                .andReturn().getResponse().getContentAsString();
        assertThat((List<?>) JsonPath.read(pending, "$.content")).hasSize(2);

        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "REVIEWED"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].predictionId").value(a1.toString()))
                .andExpect(jsonPath("$.content[0].reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.content[0].reviewedBy.username").value("operator1"))
                .andExpect(jsonPath("$.content[0].reviewNote").value("ok"))
                .andExpect(jsonPath("$.content[0].patientName").value("Review Patient A"))
                .andExpect(jsonPath("$.content[0].patientAlias").value("Alias A"));

        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "ALL"))
                .andExpect(jsonPath("$.totalElements").value(3));
        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "ALL")
                        .param("patientId", patientA.getId().toString()))
                .andExpect(jsonPath("$.totalElements").value(2));
        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "ALL").param("size", "2").param("page", "1"))
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.totalPages").value(2));
        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "ALL")
                        .param("from", t0.plusSeconds(200).toString()))
                .andExpect(jsonPath("$.totalElements").value(0));

        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("status", "NOPE"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(operator.with(get("/api/v1/prediction-reviews")).param("size", "101"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void dashboardAndPatientListStopCountingAReviewedWindowAsNeedingReview() throws Exception {
        UUID id = flagged(sessionA, 0);

        mockMvc.perform(operator.with(get("/api/v1/dashboard/summary")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.itemsNeedingReview").value(1));

        mockMvc.perform(operator.with(post(reviewUrl(sessionA, id)))).andExpect(status().isOk());

        mockMvc.perform(operator.with(get("/api/v1/dashboard/summary")))
                .andExpect(jsonPath("$.summary.itemsNeedingReview").value(0));
        mockMvc.perform(operator.with(get("/api/v1/patients")).param("q", "PT-REVW0001"))
                .andExpect(jsonPath("$.content[0].reviewStatus").value("REVIEWED"));
    }

    @Test
    void databaseRefusesInconsistentReviewData() {
        UUID completed = normal(sessionA, 0);
        UUID flaggedId = flagged(sessionA, 1);

        // Only flagged windows may carry a review.
        assertThatThrownBy(() -> jdbcTemplate.update(
                "update predictions set reviewed_by = ?, reviewed_at = now() where id = ?", operatorId, completed))
                .isInstanceOf(DataIntegrityViolationException.class);
        // A review always has both a reviewer and a time.
        assertThatThrownBy(() -> jdbcTemplate.update(
                "update predictions set reviewed_by = ? where id = ?", operatorId, flaggedId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
