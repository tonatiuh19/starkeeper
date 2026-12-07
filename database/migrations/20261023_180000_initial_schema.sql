-- StarKeeper initial schema (TiDB Cloud / MySQL 8 compatible).
-- Roles: platform_owner lives on users. Tenant roles live on tenant_memberships:
--   owner, manager, counter, technician, viewer.

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename VARCHAR(255) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (filename)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenants (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  legal_name VARCHAR(200) NULL,
  status ENUM('active','suspended') NOT NULL DEFAULT 'active',
  timezone VARCHAR(64) NOT NULL DEFAULT 'America/Los_Angeles',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tenants_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NULL,
  platform_role ENUM('platform_owner') NULL,
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  role ENUM('owner','manager','counter','technician','viewer') NOT NULL,
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_membership_tenant_user (tenant_id, user_id),
  KEY idx_membership_user (user_id),
  CONSTRAINT fk_membership_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS locations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  code VARCHAR(32) NOT NULL,
  star_station TINYINT(1) NOT NULL DEFAULT 1,
  address_line VARCHAR(200) NULL,
  city VARCHAR(80) NULL,
  state CHAR(2) NOT NULL DEFAULT 'CA',
  postal_code VARCHAR(16) NULL,
  phone VARCHAR(32) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_location_code (tenant_id, code),
  CONSTRAINT fk_location_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_assignments (
  membership_id INT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (membership_id, location_id),
  CONSTRAINT fk_assign_membership FOREIGN KEY (membership_id) REFERENCES tenant_memberships (id) ON DELETE CASCADE,
  CONSTRAINT fk_assign_location FOREIGN KEY (location_id) REFERENCES locations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS otp_codes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  email VARCHAR(255) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  purpose VARCHAR(32) NOT NULL DEFAULT 'login',
  expires_at DATETIME NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed_at DATETIME NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_otp_email (email, purpose, consumed_at),
  CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(255) NULL,
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_customers_tenant (tenant_id, last_name, first_name),
  CONSTRAINT fk_customers_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NULL,
  customer_id INT UNSIGNED NULL,
  plate VARCHAR(16) NOT NULL,
  plate_state CHAR(2) NOT NULL DEFAULT 'CA',
  vin CHAR(17) NULL,
  model_year SMALLINT NOT NULL,
  make VARCHAR(80) NOT NULL,
  model VARCHAR(80) NOT NULL,
  body_type VARCHAR(40) NULL,
  fuel_type VARCHAR(40) NULL,
  odometer INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_vehicles_plate (tenant_id, plate),
  KEY idx_vehicles_vin (tenant_id, vin),
  CONSTRAINT fk_vehicles_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_vehicles_location FOREIGN KEY (location_id) REFERENCES locations (id) ON DELETE SET NULL,
  CONSTRAINT fk_vehicles_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS visits (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NULL,
  vehicle_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NULL,
  status ENUM('checked_in','awaiting_inspection','in_inspection','awaiting_signoff','complete','cancelled') NOT NULL DEFAULT 'checked_in',
  odometer INT UNSIGNED NULL,
  notes VARCHAR(500) NULL,
  checked_in_by INT UNSIGNED NULL,
  checked_in_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_visits_tenant_status (tenant_id, status, checked_in_at),
  CONSTRAINT fk_visits_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_location FOREIGN KEY (location_id) REFERENCES locations (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_user FOREIGN KEY (checked_in_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NOT NULL,
  test_type ENUM('BAR-97','OIS') NOT NULL,
  result ENUM('pending','pass','fail','aborted') NOT NULL DEFAULT 'pending',
  guidance_fail_rate_pct DECIMAL(5,2) NULL,
  guidance_risk_level VARCHAR(32) NULL,
  odometer INT UNSIGNED NULL,
  technician_user_id INT UNSIGNED NULL,
  signed_off_by INT UNSIGNED NULL,
  signed_off_at DATETIME NULL,
  rule_version VARCHAR(64) NULL,
  notes VARCHAR(500) NULL,
  is_official TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inspections_visit (visit_id),
  CONSTRAINT fk_inspections_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_inspections_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE CASCADE,
  CONSTRAINT fk_inspections_tech FOREIGN KEY (technician_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_inspections_signoff FOREIGN KEY (signed_off_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspection_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  vehicle_id INT UNSIGNED NOT NULL,
  source ENUM('manual','bar','imported') NOT NULL DEFAULT 'manual',
  tested_at DATE NULL,
  result VARCHAR(40) NULL,
  station_name VARCHAR(160) NULL,
  odometer INT UNSIGNED NULL,
  notes VARCHAR(500) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_history_vehicle (vehicle_id, tested_at),
  CONSTRAINT fk_history_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_history_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NULL,
  customer_id INT UNSIGNED NULL,
  amount_cents INT NOT NULL,
  status ENUM('draft','issued','void') NOT NULL DEFAULT 'draft',
  memo VARCHAR(255) NULL,
  issued_by INT UNSIGNED NULL,
  issued_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_receipts_tenant (tenant_id, created_at),
  CONSTRAINT fk_receipts_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_receipts_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE SET NULL,
  CONSTRAINT fk_receipts_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_receipts_user FOREIGN KEY (issued_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NULL,
  vehicle_id INT UNSIGNED NULL,
  kind ENUM('smog_due','registration_renewal','follow_up') NOT NULL,
  due_on DATE NOT NULL,
  status ENUM('scheduled','sent','cancelled') NOT NULL DEFAULT 'scheduled',
  channel ENUM('email') NOT NULL DEFAULT 'email',
  amount_due_cents INT NULL,
  notes VARCHAR(255) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reminders_due (tenant_id, status, due_on),
  CONSTRAINT fk_reminders_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_reminders_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_reminders_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE SET NULL,
  CONSTRAINT fk_reminders_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NULL,
  actor_user_id INT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(64) NULL,
  metadata JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_tenant (tenant_id, created_at),
  CONSTRAINT fk_audit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smog_fail_rates (
  model_year SMALLINT NOT NULL,
  test_type ENUM('BAR-97','OIS') NOT NULL,
  fail_rate_pct DECIMAL(5,2) NOT NULL,
  source VARCHAR(180) NOT NULL,
  PRIMARY KEY (model_year, test_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(80) NOT NULL,
  setting_value TEXT NULL,
  description VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO smog_fail_rates (model_year, test_type, fail_rate_pct, source) VALUES
  (1988, 'BAR-97', 20.44, 'BAR Smog Check Executive Summary Report 2025'),
  (1990, 'BAR-97', 19.34, 'BAR Smog Check Executive Summary Report 2025'),
  (1995, 'BAR-97', 19.97, 'BAR Smog Check Executive Summary Report 2025'),
  (1999, 'BAR-97', 15.84, 'BAR Smog Check Executive Summary Report 2025'),
  (2000, 'OIS', 16.89, 'BAR Smog Check Executive Summary Report 2025'),
  (2005, 'OIS', 11.16, 'BAR Smog Check Executive Summary Report 2025'),
  (2010, 'OIS', 9.14, 'BAR Smog Check Executive Summary Report 2025'),
  (2015, 'OIS', 5.10, 'BAR Smog Check Executive Summary Report 2025'),
  (2018, 'OIS', 4.71, 'BAR Smog Check Executive Summary Report 2025'),
  (2020, 'OIS', 5.23, 'BAR Smog Check Executive Summary Report 2025'),
  (2023, 'OIS', 4.36, 'BAR Smog Check Executive Summary Report 2025'),
  (2025, 'OIS', 5.55, 'BAR Smog Check Executive Summary Report 2025')
ON DUPLICATE KEY UPDATE
  fail_rate_pct = VALUES(fail_rate_pct),
  source = VALUES(source);

INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('app_version', '0.0.0', 'Current deployed application version shown in admin settings'),
  ('bar_report_year', '2025', 'BAR executive summary year used by the fail-rate estimator'),
  ('overall_initial_fail_rate', '8.51', 'All-vehicle initial-test fail rate from the BAR 2025 report'),
  ('bar97_overall_fail_rate', '17.88', 'BAR-97 overall initial-test fail rate'),
  ('ois_overall_fail_rate', '7.78', 'OIS overall initial-test fail rate')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO users (email, first_name, last_name, platform_role, status)
SELECT 'alex@disruptinglabs.com', 'Alex', 'Gomez', 'platform_owner', 'active'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'alex@disruptinglabs.com');

INSERT INTO tenants (slug, name, legal_name, status, timezone)
SELECT 'jaztea', 'Jaztea', 'Jaztea', 'active', 'America/Los_Angeles'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM tenants WHERE slug = 'jaztea');

INSERT INTO locations (tenant_id, name, code, star_station, state, is_active)
SELECT t.id, 'Jaztea main station', 'MAIN', 1, 'CA', 1
FROM tenants t
WHERE t.slug = 'jaztea'
  AND NOT EXISTS (
    SELECT 1 FROM locations l WHERE l.tenant_id = t.id AND l.code = 'MAIN'
  );

INSERT INTO tenant_memberships (tenant_id, user_id, role, status)
SELECT t.id, u.id, 'owner', 'active'
FROM tenants t
JOIN users u ON u.email = 'alex@disruptinglabs.com'
WHERE t.slug = 'jaztea'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_memberships m WHERE m.tenant_id = t.id AND m.user_id = u.id
  );
