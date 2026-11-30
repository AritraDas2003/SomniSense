package com.somnisense.backend.prediction.repository;

import com.somnisense.backend.prediction.entity.InferenceJobStatus;
import com.somnisense.backend.prediction.entity.InferenceWindowJob;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface InferenceWindowJobRepository extends JpaRepository<InferenceWindowJob, UUID> {

    Optional<InferenceWindowJob> findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(
            UUID sessionId, String modelVersion, Instant windowStart, Instant windowEnd);

    @Query("select max(j.windowEnd) from InferenceWindowJob j "
            + "where j.sessionId = :sessionId and j.modelVersion = :modelVersion")
    Optional<Instant> findMaxWindowEnd(@Param("sessionId") UUID sessionId,
                                       @Param("modelVersion") String modelVersion);

    List<InferenceWindowJob> findByStatusAndNextRetryAtLessThanEqualOrderByNextRetryAtAscWindowEndAsc(
            InferenceJobStatus status, Instant now, Pageable pageable);

    List<InferenceWindowJob> findBySessionIdAndStatus(UUID sessionId, InferenceJobStatus status);

    boolean existsBySessionIdAndStatus(UUID sessionId, InferenceJobStatus status);

    @Modifying
    @Query("update InferenceWindowJob j set j.status = com.somnisense.backend.prediction.entity.InferenceJobStatus.CANCELLED, "
            + "j.nextRetryAt = null, j.updatedAt = :now "
            + "where j.sessionId = :sessionId "
            + "and j.status = com.somnisense.backend.prediction.entity.InferenceJobStatus.RETRY_WAIT")
    int cancelOpenRetriesForSession(@Param("sessionId") UUID sessionId, @Param("now") Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "insert into inference_window_jobs "
            + "(id, session_id, model_version, window_start, window_end, status, job_kind, "
            + "attempt_count, next_retry_at, last_error, created_at, updated_at) "
            + "values (:id, :sessionId, :modelVersion, :windowStart, :windowEnd, 'RETRY_WAIT', 'BACKFILL', "
            + "0, :nextRetryAt, null, :now, :now) "
            + "on conflict (session_id, model_version, window_start, window_end) do update set "
            + "job_kind = 'BACKFILL', "
            + "status = 'RETRY_WAIT', "
            + "attempt_count = 0, "
            + "next_retry_at = excluded.next_retry_at, "
            + "last_error = null, "
            + "updated_at = greatest(inference_window_jobs.updated_at, excluded.updated_at) "
            + "where inference_window_jobs.job_kind <> 'BACKFILL' "
            + "and inference_window_jobs.status not in ('RETRY_WAIT', 'CANCELLED')",
            nativeQuery = true)
    int scheduleBackfillAtomic(
            @Param("id") UUID id,
            @Param("sessionId") UUID sessionId,
            @Param("modelVersion") String modelVersion,
            @Param("windowStart") Instant windowStart,
            @Param("windowEnd") Instant windowEnd,
            @Param("nextRetryAt") Instant nextRetryAt,
            @Param("now") Instant now);
}
