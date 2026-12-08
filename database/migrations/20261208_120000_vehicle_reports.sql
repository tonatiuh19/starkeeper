-- AutoCheck (Experian) vehicle history reports, run at the customer's request on a visit.
-- Report content never lives in TiDB: it sits in US object storage (Vercel Blob, iad1).
-- This row only holds the VIN, who asked, who ran it, and a pointer, then the 90-day purge state.
CREATE TABLE IF NOT EXISTS vehicle_reports (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  provider ENUM('autocheck') NOT NULL DEFAULT 'autocheck',
  mode ENUM('sandbox','live') NOT NULL,
  vin CHAR(17) NOT NULL,
  consent_name VARCHAR(120) NOT NULL,
  storage_ref VARCHAR(512) NULL,
  status ENUM('ready','purged') NOT NULL DEFAULT 'ready',
  expires_at DATETIME NOT NULL,
  purged_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_vehicle_reports_visit (tenant_id, visit_id),
  KEY idx_vehicle_reports_expiry (status, expires_at),
  CONSTRAINT fk_vreport_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_vreport_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE CASCADE,
  CONSTRAINT fk_vreport_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE receipt_lines
  MODIFY kind ENUM('smog','certificate','repair','discount','vehicle_report') NOT NULL;
