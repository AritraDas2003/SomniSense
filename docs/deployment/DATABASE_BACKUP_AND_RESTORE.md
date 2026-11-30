# SOMNISENSE — PostgreSQL 19 Backup & Restore Operations Guide

**Database Version:** PostgreSQL 19.0 (`postgres:19.0-alpine3.23`)  
**Compose Database (`POSTGRES_DB` default):** `somnisense_db`  
**Compose User (`POSTGRES_USER` default):** `postgres`  
**Persistent Volume:** `somnisense_postgres_data` mounted at `/var/lib/postgresql` (`PGDATA=/var/lib/postgresql/19/docker`)  

> **Safety Rules:** Never embed plaintext passwords in commands or scripts. Never commit `backups/` or `*.dump` files to Git. Never run a destructive restore against the active demonstration database without taking a pre-restore backup and obtaining explicit operator confirmation.

---

## 1. Non-Destructive Online Backup (`pg_dump -Fc`)

SOMNISENSE uses PostgreSQL custom format (`-Fc`), which provides built-in compression, preserves schemas (`public`, Flyway `flyway_schema_history`, `V1`–`V8` constraints/indexes/enums), and supports selective inspection (`pg_restore --list`).

### Automated Backup Scripts
- **Windows PowerShell:**
  ```powershell
  .\scripts\docker\backup.ps1
  ```
- **Linux / macOS (Bash):**
  ```bash
  ./scripts/docker/backup.sh
  ```

Behavior guaranteed by both scripts:
1. Confirms `somnisense-postgres-1` is `healthy` and accepting connections via `pg_isready` (does **not** stop the running application).
2. Writes a timestamped archive to `backups/somnisense_db_<YYYYMMDD_HHMMSS>.dump` (under git-ignored `backups/`).
3. Uses a `.NET BaseStream` binary stream on Windows (preventing PowerShell CRLF/UTF-16 encoding corruption) and `umask 077` on Linux/macOS.
4. Refuses to overwrite existing backup files and never deletes historical backups automatically.
5. Verifies archive integrity by streaming the host `.dump` file back through `pg_restore --list` and confirming non-zero object TOC entries.

### Manual Archive Inspection
```powershell
Get-Item backups\*.dump | Select-Object Name, Length, LastWriteTime
Get-Content backups\somnisense_db_<timestamp>.dump -AsByteStream -Raw | docker compose --env-file .env.docker exec -T postgres pg_restore --list
```
*(In Bash: `docker compose --env-file .env.docker exec -T postgres pg_restore --list < backups/somnisense_db_<timestamp>.dump`)*

### Backup Storage & Protection
- `backups/`, `*.dump`, and `*.sql.gz` are excluded in [.gitignore](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/.gitignore).
- Store critical pre-demo snapshots offline/in encrypted team storage paired cleanly (if needed for auditability) alongside recovery notes—still keep `.env.docker` separate from backups if sharing archives!

---

## 2. Controlled Restore Policy (Never One-Click Over Active DB)

We deliberately **do not** ship an automated one-click restore script that overwrites `somnisense_db`. Any restore must follow this controlled, operator-confirmed sequence:

1. **Confirm Target & Take Pre-Restore Safety Backup:** Run `.\scripts\docker\backup.ps1` on the active database first if any records matter.
2. **Test Against a Separate Clean Database First:** Restore into a freshly created isolated database (e.g., `somnisense_restore_verify`) or a disposable temporary PostgreSQL 19 container—never over live `somnisense_db` while `backend` is writing.
3. **Destructive Flag Warning:** Flags such as `pg_restore --clean --if-exists` **drop and recreate** existing tables, constraints, and data inside the target database. Passing `--clean` against `somnisense_db` erases every patient, user, session, reading, and prediction recorded since the backup timestamp!

### Restoring Into a Fresh Isolated Target Database (Non-Destructive)
```powershell
# 1. Verify archive table of contents
docker compose --env-file .env.docker exec -T postgres pg_restore --list < backups/somnisense_db_<timestamp>.dump

# 2. Create a clean empty target DB inside running postgres container
docker compose --env-file .env.docker exec -T postgres createdb -U postgres somnisense_restore_verify

# 3. Stream backup into the isolated database (--no-owner keeps target ownership clean)
Get-Content backups\somnisense_db_<timestamp>.dump -AsByteStream -Raw | docker compose --env-file .env.docker exec -T postgres pg_restore -U postgres -d somnisense_restore_verify --exit-on-error --no-owner

# 4. Validate row counts & Flyway history in isolated DB
docker compose --env-file .env.docker exec -T postgres psql -U postgres -d somnisense_restore_verify -c "SELECT count(*) AS flyway_ok FROM flyway_schema_history WHERE success = true;"
```
*(If promoting a restored database on a brand-new host: stop `backend`, restore into an empty `somnisense_db`, start `backend`, and confirm Flyway + Hibernate `ddl-auto=validate` start cleanly.)*
