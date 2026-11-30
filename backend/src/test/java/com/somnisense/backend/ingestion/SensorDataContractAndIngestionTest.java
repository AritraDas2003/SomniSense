package com.somnisense.backend.ingestion;

import com.jayway.jsonpath.JsonPath;
import com.somnisense.backend.ai.client.AiSidecarClient;
import com.somnisense.backend.ai.config.AiProperties;
import com.somnisense.backend.ai.config.AiSchedulerProperties;
import com.somnisense.backend.ai.service.WindowEvaluationService;
import com.somnisense.backend.common.domain.SensorDataContract;
import com.somnisense.backend.common.domain.SensorDataContract.ChannelValueClassification;
import com.somnisense.backend.prediction.entity.InputQualityStatus;
import com.somnisense.backend.prediction.entity.PredictionStatus;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.reading.repository.SensorReadingRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 3A contract regression tests verifying canonical domain boundaries, partial-null ingestion,
 * out-of-model-range reporting, and propagation into WindowEvaluationService/predictions.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SensorDataContractAndIngestionTest extends IngestionTestBase {

    @Autowired
    private SensorReadingRepository readingRepository;
    @Autowired
    private PredictionService predictionService;
    @Autowired
    private JsonMapper jsonMapper;

    @Test
    void contractClassifiesEveryBoundaryDeterministically() {
        assertThat(SensorDataContract.classifySpo2(null)).isEqualTo(ChannelValueClassification.MISSING);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("39.99")))
                .isEqualTo(ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("40.00")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("45.00")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("49.99")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("50.00")))
                .isEqualTo(ChannelValueClassification.VALID_MODEL_INPUT);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("100.00")))
                .isEqualTo(ChannelValueClassification.VALID_MODEL_INPUT);
        assertThat(SensorDataContract.classifySpo2(new BigDecimal("100.01")))
                .isEqualTo(ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE);

        assertThat(SensorDataContract.classifyHeartRate(null)).isEqualTo(ChannelValueClassification.MISSING);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("19.99")))
                .isEqualTo(ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("20.00")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("29.99")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("30.00")))
                .isEqualTo(ChannelValueClassification.VALID_MODEL_INPUT);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("220.00")))
                .isEqualTo(ChannelValueClassification.VALID_MODEL_INPUT);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("220.01")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("250.00")))
                .isEqualTo(ChannelValueClassification.OUT_OF_MODEL_RANGE);
        assertThat(SensorDataContract.classifyHeartRate(new BigDecimal("250.01")))
                .isEqualTo(ChannelValueClassification.OUT_OF_PHYSICAL_STORAGE_RANGE);
    }

    @Test
    void ingestionTracksOutOfModelRangeCountsSeparatelyFromStorageRejectsAndAcceptsPartialNulls() throws Exception {
        Instant t = Instant.now().minusSeconds(120).truncatedTo(ChronoUnit.SECONDS);
        String body = batch("DEV-ING1",
                reading("k-valid", t, "96.0", "68.0"),
                reading("k-partial-spo2", t.plusSeconds(1), "95.0", "null"),
                reading("k-partial-hr", t.plusSeconds(1).plusMillis(300), "null", "71.0"),
                reading("k-b9-spo2-45", t.plusSeconds(2), "45.0", "70.0"),
                reading("k-b9-hr-240", t.plusSeconds(3), "96.0", "240.0"),
                reading("k-reject-low-spo2", t.plusSeconds(4), "39.99", "70.0"),
                reading("k-reject-high-hr", t.plusSeconds(5), "96.0", "250.01")
        );

        MvcResult result = ingest(KEY, body);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        String json = result.getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(json, "$.accepted")).isEqualTo(5);
        assertThat((Integer) JsonPath.read(json, "$.outOfModelRange")).isEqualTo(2);
        List<String> reasons = JsonPath.read(json, "$.rejected[*].reason");
        assertThat(reasons).containsExactly("SPO2_OUT_OF_RANGE", "HEART_RATE_OUT_OF_RANGE");
    }

    @Test
    void b9OutOfModelRangeReadingPersistedThroughIngestionFlowsExplicitlyIntoRejectedPrediction() throws Exception {
        Instant base = Instant.now().minusSeconds(120).truncatedTo(ChronoUnit.SECONDS);
        MvcResult ingestRes = ingest(KEY, batch("DEV-ING1",
                reading("b9-1", base.plusSeconds(10), "45.0", "70.0")));
        assertThat(ingestRes.getResponse().getStatus()).isEqualTo(200);
        assertThat((Integer) JsonPath.read(ingestRes.getResponse().getContentAsString(), "$.outOfModelRange")).isEqualTo(1);

        AtomicReference<Double> observedSpo2 = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        try {
            server.createContext("/internal/ai/evaluate-window", exchange -> {
                String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                List<Double> spo2s = JsonPath.read(reqBody, "$.readings[*].spo2");
                observedSpo2.set(spo2s.get(0));
                String reply = "{\"sessionId\":\"" + session.getId()
                        + "\",\"modelVersion\":\"phase7_model_c:1.0.0\","
                        + "\"windowStart\":\"" + base + "\",\"windowEnd\":\"" + base.plusSeconds(60) + "\","
                        + "\"predictionStatus\":\"REJECTED\",\"predictedClass\":null,\"confidenceScore\":null,"
                        + "\"inputQualityStatus\":\"REJECTED\",\"decisionThreshold\":0.50,"
                        + "\"processingTimeMs\":4,\"errorMessage\":\"SPO2:OUT_OF_MODEL_RANGE\"}";
                byte[] bytes = reply.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
                exchange.close();
            });
            server.start();

            AiProperties props = new AiProperties("http://127.0.0.1:" + server.getAddress().getPort(),
                    "test-internal-ai-key-0123456789abcdef-0123456789",
                    Duration.ofSeconds(1), Duration.ofSeconds(2), "phase7_model_c:1.0.0");
            AiSidecarClient client = new AiSidecarClient(props, jsonMapper);
            WindowEvaluationService wes = new WindowEvaluationService(
                    sessionRepository, readingRepository, client, predictionService, props, new AiSchedulerProperties());

            var recorded = wes.evaluateAndPersist(session.getId(), base, base.plusSeconds(60));
            assertThat(observedSpo2.get()).isEqualTo(45.0);
            assertThat(recorded.getPrediction().getPredictionStatus()).isEqualTo(PredictionStatus.REJECTED);
            assertThat(recorded.getPrediction().getInputQualityStatus()).isEqualTo(InputQualityStatus.REJECTED);
            assertThat(recorded.getPrediction().getErrorMessage()).isEqualTo("SPO2:OUT_OF_MODEL_RANGE");
        } finally {
            server.stop(0);
        }
    }
}
