package com.somnisense.backend.report.controller;

import com.somnisense.backend.report.dto.SessionReportResponse;
import com.somnisense.backend.report.service.ReportService;
import com.somnisense.backend.security.AuthenticatedUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Complete session report. ADMIN and OPERATOR. Generating a report is audited. See docs/api/REPORTS.md. */
@RestController
@RequestMapping("/api/v1/sessions")
@PreAuthorize("hasAnyRole('ADMIN', 'OPERATOR')")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    /** GET /api/v1/sessions/{id}/report: session, patient, device, all readings summarised, all prediction windows. */
    @GetMapping("/{id}/report")
    public SessionReportResponse report(@PathVariable UUID id, @AuthenticationPrincipal AuthenticatedUser actor) {
        return reportService.generate(id, actor.getId());
    }
}
