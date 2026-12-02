package com.somnisense.backend.prediction.controller;

import com.somnisense.backend.common.response.PageResponse;
import com.somnisense.backend.prediction.dto.LatestPredictionResponse;
import com.somnisense.backend.prediction.dto.PredictionResponse;
import com.somnisense.backend.prediction.dto.ReviewPredictionRequest;
import com.somnisense.backend.prediction.service.PredictionReviewService;
import com.somnisense.backend.prediction.service.PredictionService;
import com.somnisense.backend.security.AuthenticatedUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.UUID;

/**
 * Prediction history and latest result for a monitoring session (Stage 2). Staff only.
 * See docs/api/PREDICTIONS.md.
 */
@RestController
@RequestMapping("/api/v1/sessions/{sessionId}/predictions")
@PreAuthorize("hasAnyRole('ADMIN', 'OPERATOR')")
public class PredictionController {

    private final PredictionService predictionService;

    private final PredictionReviewService reviewService;

    public PredictionController(PredictionService predictionService, PredictionReviewService reviewService) {
        this.predictionService = predictionService;
        this.reviewService = reviewService;
    }

    /**
     * GET /api/v1/sessions/{sessionId}/predictions?from=...&to=...&page=0&size=20
     * Newest-first by windowEnd DESC, processedAt DESC, id ASC. Bounded page size [1..100].
     */
    @GetMapping
    public PageResponse<PredictionResponse> list(@PathVariable UUID sessionId,
                                                 @RequestParam(required = false) Instant from,
                                                 @RequestParam(required = false) Instant to,
                                                 @RequestParam(defaultValue = "0") @Min(0) int page,
                                                 @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return predictionService.list(sessionId, from, to, page, size);
    }

    /**
     * POST /api/v1/sessions/{sessionId}/predictions/{predictionId}/review
     * Marks a NEEDS_REVIEW window as reviewed by the signed-in staff member. Body optional: {"note": "..."}.
     * Safe to repeat: an already reviewed window is returned unchanged.
     */
    @PostMapping("/{predictionId}/review")
    public PredictionResponse review(@PathVariable UUID sessionId, @PathVariable UUID predictionId,
                                     @Valid @RequestBody(required = false) ReviewPredictionRequest request,
                                     @AuthenticationPrincipal AuthenticatedUser actor) {
        return reviewService.review(sessionId, predictionId, request == null ? null : request.getNote(), actor.getId());
    }

    @GetMapping("/latest")
    public LatestPredictionResponse latest(@PathVariable UUID sessionId) {
        return predictionService.latest(sessionId);
    }
}
