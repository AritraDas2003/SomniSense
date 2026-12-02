package com.somnisense.backend.prediction.controller;

import com.somnisense.backend.common.response.PageResponse;
import com.somnisense.backend.prediction.dto.ReviewQueueItemResponse;
import com.somnisense.backend.prediction.service.PredictionReviewService;
import com.somnisense.backend.prediction.service.PredictionReviewService.QueueFilter;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.UUID;

/**
 * Staff review queue across all sessions: windows the model flagged as NEEDS_REVIEW.
 * ADMIN and OPERATOR. See docs/api/PREDICTIONS.md.
 */
@RestController
@RequestMapping("/api/v1/prediction-reviews")
@PreAuthorize("hasAnyRole('ADMIN', 'OPERATOR')")
public class ReviewQueueController {

    private final PredictionReviewService reviewService;

    public ReviewQueueController(PredictionReviewService reviewService) {
        this.reviewService = reviewService;
    }

    /**
     * GET /api/v1/prediction-reviews?status=PENDING|REVIEWED|ALL&amp;patientId=&amp;from=&amp;to=&amp;page=0&amp;size=20
     * Newest window first. status defaults to PENDING. from/to filter windowEnd in [from, to).
     */
    @GetMapping
    public PageResponse<ReviewQueueItemResponse> list(@RequestParam(defaultValue = "PENDING") QueueFilter status,
                                                      @RequestParam(required = false) UUID patientId,
                                                      @RequestParam(required = false) Instant from,
                                                      @RequestParam(required = false) Instant to,
                                                      @RequestParam(defaultValue = "0") @Min(0) int page,
                                                      @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return reviewService.queue(status, patientId, from, to, page, size);
    }
}
