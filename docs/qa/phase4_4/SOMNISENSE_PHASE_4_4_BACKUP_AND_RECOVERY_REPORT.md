# SOMNISENSE Phase 4.4 — Database Backup & Recovery Verification Report

**Phase:** 4.4 — Deployment Readiness, Team Handover & Operational Hardening  
**Target Database:** PostgreSQL `19.0` (`somnisense_db` on volume `somnisense_postgres_data`)  
**Verdict:** **PASS**

---

## 1. Backup Mechanism & Git Hygiene

- Created non-destructive PostgreSQL custom-format backup scripts:
  - Windows PowerShell: [`scripts/docker/backup.ps1`](../../../scripts/docker/backup.ps1) (streams raw `pg_dump -Fc` bytes via `.NET System.Diagnostics.Process` `BaseStream` to prevent PowerShell text-encoding corruption)
  - POSIX Bash: [`scripts/docker/backup.sh`](../../../scripts/docker/backup.sh) (`umask 077`, `pg_dump -Fc`, `pg_restore --list` validation; verified LF line endings and `bash -n` exit `0`)
- Updated [`.gitignore`](../../../.gitignore) to ignore `backups/`, `*.dump`, and `*.sql.gz`:
  - `git check-ignore -v .env.docker` -> `.gitignore:8:.env.docker`
  - `git check-ignore -v backups/test.dump` -> `.gitignore:23:backups/`

---

## 2. Live Backup Execution & `pg_restore --list` Integrity Proof

Executed `.\scripts\docker\backup.ps1` cleanly against the healthy running `somnisense-postgres-1` container (`somnisense_db`), as recorded in [`backup_and_restore_verification.txt`](../evidence/phase4_4/backup_and_restore_verification.txt):

- **Generated Archive:** `backups/somnisense_db_20261129_212308.dump`
- **File Size:** `44,464` bytes
- **Integrity Check (`pg_restore --list`):** Exit code `0`, **`85` TOC items** verified from host file back through container `pg_restore`.
- **Running Containers Interrupted:** Zero (non-destructive online backup).

---

## 3. Controlled Isolated Temporary Restore Verification

To prove the archive is genuinely restorable without disturbing active `somnisense_db` data:

1. Created clean temporary database `somnisense_restore_verify_tmp` inside running `somnisense-postgres-1`.
2. Restored host archive `backups/somnisense_db_20261129_212308.dump` into `somnisense_restore_verify_tmp` using `pg_restore --no-owner --no-privileges --exit-on-error` (exit code **`0`**).
3. Verified restored counts inside `somnisense_restore_verify_tmp`:
   - `users = 2`
   - `patients = 1`
   - `sessions = 1`
   - `readings = 66`
   - `predictions = 1`
   - `flyway_ok = 8` (`flyway_schema_history` all `success = true`)
4. Dropped `somnisense_restore_verify_tmp` cleanly (`Temporary DB dropped cleanly: true`).
5. Re-queried live `somnisense_db` and confirmed **100% unchanged counts** (`users=2, patients=1, sessions=1, readings=66, predictions=1, flyway_ok=8`).

---

## 4. Operational Recovery Safeguard Policy

Documented in [`DATABASE_BACKUP_AND_RESTORE.md`](../../deployment/DATABASE_BACKUP_AND_RESTORE.md):
- Pre-restore safety snapshot mandatory before any destructive operation.
- Never overwrite live `somnisense_db` directly without isolated staging/temporary verification first.
- Never use `docker compose down -v` as a troubleshooting shortcut.
