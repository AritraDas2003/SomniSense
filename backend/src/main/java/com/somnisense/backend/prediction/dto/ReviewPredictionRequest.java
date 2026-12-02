package com.somnisense.backend.prediction.dto;

import jakarta.validation.constraints.Size;

/**
 * Body of POST /api/v1/sessions/{sessionId}/predictions/{predictionId}/review.
 * The body is optional; a blank note is stored as no note. The reviewer and the time come from the server.
 */
public class ReviewPredictionRequest {

    @Size(max = 1000)
    private String note;

    public ReviewPredictionRequest() {
    }

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }
}
