-- AutoCheck live reports come from the Gomez Report Hub (async job, 1-4 min).
-- TiDB keeps only the job state. Report content stays in US object storage (storage_ref) as before.
ALTER TABLE vehicle_reports
  MODIFY status ENUM('ready','purged','pending','failed') NOT NULL DEFAULT 'ready';
ALTER TABLE vehicle_reports ADD COLUMN hub_job_id VARCHAR(64) NULL;
ALTER TABLE vehicle_reports ADD COLUMN hub_report_id VARCHAR(64) NULL;
ALTER TABLE vehicle_reports ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE vehicle_reports ADD COLUMN job_status VARCHAR(16) NULL;
ALTER TABLE vehicle_reports ADD COLUMN error_code VARCHAR(40) NULL;
ALTER TABLE vehicle_reports ADD COLUMN eta_seconds INT UNSIGNED NULL;
ALTER TABLE vehicle_reports ADD COLUMN completed_at DATETIME NULL;
