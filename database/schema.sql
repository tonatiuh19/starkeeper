-- StarKeeper initial schema (TiDB Cloud / MySQL 8 compatible).
-- Roles: platform_owner lives on users. Tenant roles live on tenant_memberships:
--   owner, manager, technician, viewer. The counter value remains in the enum for old rows and is stored as technician.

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
  shop_type ENUM('star','non_star') NOT NULL DEFAULT 'star',
  service_mode ENUM('smog','safety') NOT NULL DEFAULT 'smog',
  ard_number VARCHAR(32) NULL,
  bar_station_url VARCHAR(255) NULL,
  opens_at TIME NULL,
  closes_at TIME NULL,
  no_sale_daily_limit INT NOT NULL DEFAULT 3,
  enforce_close TINYINT(1) NOT NULL DEFAULT 0,
  idle_lock_minutes INT NOT NULL DEFAULT 5,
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
  pin_hash VARCHAR(128) NULL, -- legacy; PINs live on tenant_memberships
  pin_salt VARCHAR(32) NULL, -- legacy
  platform_role ENUM('platform_owner') NULL,
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS console_locks (
  token_hash CHAR(64) NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_hash),
  KEY idx_console_locks_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  role ENUM('owner','manager','counter','technician','viewer') NOT NULL,
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  pin_hash VARCHAR(128) NULL,
  pin_salt VARCHAR(32) NULL,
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
  station_requirement ENUM('star','smog') NULL,
  risk_level VARCHAR(16) NULL,
  risk_flags JSON NULL,
  star_destination_tenant_id INT UNSIGNED NULL,
  driver_user_id INT UNSIGNED NULL,
  departed_at DATETIME NULL,
  returned_at DATETIME NULL,
  customer_told TINYINT(1) NOT NULL DEFAULT 0,
  no_sale_reason ENUM('price','left','not_ready','return_later','other_shop','sent_to_star','other') NULL,
  no_sale_note VARCHAR(500) NULL,
  no_sale_return_on DATE NULL,
  no_sale_by INT UNSIGNED NULL,
  no_sale_at DATETIME NULL,
  after_hours TINYINT(1) NOT NULL DEFAULT 0,
  repeat_vin TINYINT(1) NOT NULL DEFAULT 0,
  checked_in_by INT UNSIGNED NULL,
  checked_in_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_visits_tenant_status (tenant_id, status, checked_in_at),
  KEY idx_visits_actor (tenant_id, checked_in_by, status),
  CONSTRAINT fk_visits_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_location FOREIGN KEY (location_id) REFERENCES locations (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_user FOREIGN KEY (checked_in_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_star_dest FOREIGN KEY (star_destination_tenant_id) REFERENCES tenants (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_driver FOREIGN KEY (driver_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_nosale FOREIGN KEY (no_sale_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NOT NULL,
  test_type ENUM('BAR-97','OIS') NULL,
  result ENUM('pending','pass','fail','aborted') NOT NULL DEFAULT 'pending',
  guidance_fail_rate_pct DECIMAL(5,2) NULL,
  guidance_risk_level VARCHAR(32) NULL,
  odometer INT UNSIGNED NULL,
  technician_user_id INT UNSIGNED NULL,
  signed_off_by INT UNSIGNED NULL,
  signed_off_at DATETIME NULL,
  rule_version VARCHAR(64) NULL,
  notes VARCHAR(500) NULL,
  fail_reason ENUM('emissions','visual','functional','obd','other','brakes','lamps','tires','steering') NULL,
  retest_at DATETIME NULL,
  retest_notes VARCHAR(500) NULL,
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
  payment_method ENUM('card','cash') NULL,
  approval_status ENUM('none','pending','approved','rejected') NOT NULL DEFAULT 'none',
  approval_reason VARCHAR(255) NULL,
  approved_by INT UNSIGNED NULL,
  approved_at DATETIME NULL,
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

CREATE TABLE IF NOT EXISTS registration_notices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  vehicle_id INT UNSIGNED NULL,
  customer_id INT UNSIGNED NULL,
  reminder_id INT UNSIGNED NULL,
  plate VARCHAR(16) NOT NULL,
  vin CHAR(17) NULL,
  station_requirement ENUM('star','smog') NOT NULL,
  due_on DATE NOT NULL,
  amount_due_cents INT NOT NULL,
  renewal_id VARCHAR(32) NULL,
  notes VARCHAR(255) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notices_tenant (tenant_id, due_on),
  CONSTRAINT fk_notices_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_notices_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles (id) ON DELETE SET NULL,
  CONSTRAINT fk_notices_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_notices_reminder FOREIGN KEY (reminder_id) REFERENCES reminders (id) ON DELETE SET NULL,
  CONSTRAINT fk_notices_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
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

CREATE TABLE IF NOT EXISTS receipt_lines (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  receipt_id INT UNSIGNED NOT NULL,
  kind ENUM('smog','certificate','repair','discount','vehicle_report') NOT NULL,
  description VARCHAR(160) NULL,
  amount_cents INT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_lines_receipt (receipt_id),
  CONSTRAINT fk_lines_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_lines_receipt FOREIGN KEY (receipt_id) REFERENCES receipts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS visit_photos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NOT NULL,
  kind ENUM('plate','car','report') NOT NULL,
  content_type VARCHAR(40) NOT NULL,
  image MEDIUMBLOB NOT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_photo_visit (visit_id, kind),
  CONSTRAINT fk_photos_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_photos_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE CASCADE,
  CONSTRAINT fk_photos_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lookup_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  visit_id INT UNSIGNED NULL,
  user_id INT UNSIGNED NULL,
  provider ENUM('bar','autocheck','vinaudit') NOT NULL,
  vin CHAR(17) NOT NULL,
  configured TINYINT(1) NOT NULL DEFAULT 0,
  star_required VARCHAR(16) NULL,
  summary VARCHAR(500) NULL,
  raw_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_lookup_vin (tenant_id, vin, created_at),
  KEY idx_lookup_visit (visit_id),
  CONSTRAINT fk_lookup_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_lookup_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE SET NULL,
  CONSTRAINT fk_lookup_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS time_punches (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  punched_in_at DATETIME NOT NULL,
  punched_out_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_punches_user (tenant_id, user_id, punched_in_at),
  CONSTRAINT fk_punches_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_punches_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cash_closes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  business_date DATE NOT NULL,
  cash_cents INT NOT NULL,
  card_cents INT NOT NULL,
  invoice_cents INT NOT NULL,
  note VARCHAR(255) NULL,
  closed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_close_day (tenant_id, business_date),
  CONSTRAINT fk_close_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_close_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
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
  (1976, 'BAR-97', 21.05, 'BAR Smog Check Executive Summary Report 2025'),
  (1977, 'BAR-97', 20.32, 'BAR Smog Check Executive Summary Report 2025'),
  (1978, 'BAR-97', 19.68, 'BAR Smog Check Executive Summary Report 2025'),
  (1979, 'BAR-97', 20.04, 'BAR Smog Check Executive Summary Report 2025'),
  (1980, 'BAR-97', 19.45, 'BAR Smog Check Executive Summary Report 2025'),
  (1981, 'BAR-97', 21.85, 'BAR Smog Check Executive Summary Report 2025'),
  (1982, 'BAR-97', 21.50, 'BAR Smog Check Executive Summary Report 2025'),
  (1983, 'BAR-97', 20.75, 'BAR Smog Check Executive Summary Report 2025'),
  (1984, 'BAR-97', 20.85, 'BAR Smog Check Executive Summary Report 2025'),
  (1985, 'BAR-97', 21.45, 'BAR Smog Check Executive Summary Report 2025'),
  (1986, 'BAR-97', 20.24, 'BAR Smog Check Executive Summary Report 2025'),
  (1987, 'BAR-97', 21.30, 'BAR Smog Check Executive Summary Report 2025'),
  (1988, 'BAR-97', 20.44, 'BAR Smog Check Executive Summary Report 2025'),
  (1989, 'BAR-97', 19.48, 'BAR Smog Check Executive Summary Report 2025'),
  (1990, 'BAR-97', 19.34, 'BAR Smog Check Executive Summary Report 2025'),
  (1991, 'BAR-97', 18.89, 'BAR Smog Check Executive Summary Report 2025'),
  (1992, 'BAR-97', 18.98, 'BAR Smog Check Executive Summary Report 2025'),
  (1993, 'BAR-97', 21.39, 'BAR Smog Check Executive Summary Report 2025'),
  (1994, 'BAR-97', 20.73, 'BAR Smog Check Executive Summary Report 2025'),
  (1995, 'BAR-97', 19.97, 'BAR Smog Check Executive Summary Report 2025'),
  (1996, 'BAR-97', 19.90, 'BAR Smog Check Executive Summary Report 2025'),
  (1997, 'BAR-97', 18.88, 'BAR Smog Check Executive Summary Report 2025'),
  (1998, 'BAR-97', 19.02, 'BAR Smog Check Executive Summary Report 2025'),
  (1999, 'BAR-97', 15.84, 'BAR Smog Check Executive Summary Report 2025'),
  (2000, 'OIS', 16.89, 'BAR Smog Check Executive Summary Report 2025'),
  (2001, 'OIS', 15.32, 'BAR Smog Check Executive Summary Report 2025'),
  (2002, 'OIS', 14.86, 'BAR Smog Check Executive Summary Report 2025'),
  (2003, 'OIS', 12.71, 'BAR Smog Check Executive Summary Report 2025'),
  (2004, 'OIS', 12.99, 'BAR Smog Check Executive Summary Report 2025'),
  (2005, 'OIS', 11.16, 'BAR Smog Check Executive Summary Report 2025'),
  (2006, 'OIS', 11.31, 'BAR Smog Check Executive Summary Report 2025'),
  (2007, 'OIS', 8.85, 'BAR Smog Check Executive Summary Report 2025'),
  (2008, 'OIS', 9.48, 'BAR Smog Check Executive Summary Report 2025'),
  (2009, 'OIS', 7.80, 'BAR Smog Check Executive Summary Report 2025'),
  (2010, 'OIS', 9.14, 'BAR Smog Check Executive Summary Report 2025'),
  (2011, 'OIS', 7.69, 'BAR Smog Check Executive Summary Report 2025'),
  (2012, 'OIS', 9.12, 'BAR Smog Check Executive Summary Report 2025'),
  (2013, 'OIS', 6.38, 'BAR Smog Check Executive Summary Report 2025'),
  (2014, 'OIS', 7.33, 'BAR Smog Check Executive Summary Report 2025'),
  (2015, 'OIS', 5.10, 'BAR Smog Check Executive Summary Report 2025'),
  (2016, 'OIS', 6.12, 'BAR Smog Check Executive Summary Report 2025'),
  (2017, 'OIS', 4.18, 'BAR Smog Check Executive Summary Report 2025'),
  (2018, 'OIS', 4.71, 'BAR Smog Check Executive Summary Report 2025'),
  (2019, 'OIS', 5.64, 'BAR Smog Check Executive Summary Report 2025'),
  (2020, 'OIS', 5.23, 'BAR Smog Check Executive Summary Report 2025'),
  (2021, 'OIS', 4.77, 'BAR Smog Check Executive Summary Report 2025'),
  (2022, 'OIS', 4.43, 'BAR Smog Check Executive Summary Report 2025'),
  (2023, 'OIS', 4.36, 'BAR Smog Check Executive Summary Report 2025'),
  (2024, 'OIS', 4.52, 'BAR Smog Check Executive Summary Report 2025'),
  (2025, 'OIS', 5.55, 'BAR Smog Check Executive Summary Report 2025'),
  (2026, 'OIS', 1.02, 'BAR Smog Check Executive Summary Report 2025')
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

INSERT INTO tenants (slug, name, legal_name, status, timezone, shop_type, ard_number, bar_station_url, opens_at, closes_at, no_sale_daily_limit, enforce_close)
SELECT 'pomona', 'Pomona', 'Pomona', 'active', 'America/Los_Angeles', 'star', '294567', 'https://www.bar.ca.gov/star/report/station?id=294567', '08:00:00', '18:00:00', 3, 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tenants WHERE slug = 'pomona');

INSERT INTO tenants (slug, name, legal_name, status, timezone, shop_type, ard_number, bar_station_url, opens_at, closes_at, no_sale_daily_limit, enforce_close)
SELECT 'ontario', 'Ontario', 'Ontario', 'active', 'America/Los_Angeles', 'star', '297891', 'https://www.bar.ca.gov/star/report/station?id=297891', '08:00:00', '18:00:00', 3, 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tenants WHERE slug = 'ontario');

INSERT INTO tenants (slug, name, legal_name, status, timezone, shop_type, ard_number, bar_station_url, opens_at, closes_at, no_sale_daily_limit, enforce_close)
SELECT 'highland', 'Highland', 'Highland', 'active', 'America/Los_Angeles', 'star', 'TC298273', 'https://www.bar.ca.gov/star/report/station?id=298273', '08:00:00', '18:00:00', 3, 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM tenants WHERE slug = 'highland');

INSERT INTO locations (tenant_id, name, code, star_station, city, state, is_active)
SELECT t.id, 'Pomona', 'MAIN', 1, 'Pomona', 'CA', 1 FROM tenants t
WHERE t.slug = 'pomona' AND NOT EXISTS (SELECT 1 FROM locations l WHERE l.tenant_id = t.id AND l.code = 'MAIN');

INSERT INTO locations (tenant_id, name, code, star_station, city, state, is_active)
SELECT t.id, 'Ontario', 'MAIN', 1, 'Ontario', 'CA', 1 FROM tenants t
WHERE t.slug = 'ontario' AND NOT EXISTS (SELECT 1 FROM locations l WHERE l.tenant_id = t.id AND l.code = 'MAIN');

INSERT INTO locations (tenant_id, name, code, star_station, city, state, is_active)
SELECT t.id, 'Highland', 'MAIN', 1, 'Highland', 'CA', 1 FROM tenants t
WHERE t.slug = 'highland' AND NOT EXISTS (SELECT 1 FROM locations l WHERE l.tenant_id = t.id AND l.code = 'MAIN');

INSERT INTO tenant_memberships (tenant_id, user_id, role, status)
SELECT t.id, u.id, 'owner', 'active'
FROM tenants t
JOIN users u ON u.email = 'alex@disruptinglabs.com'
WHERE t.slug IN ('pomona', 'ontario', 'highland')
  AND NOT EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.tenant_id = t.id AND m.user_id = u.id);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scope VARCHAR(32) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_auth_attempts_lookup (scope, subject, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  status ENUM('ready','purged','pending','failed') NOT NULL DEFAULT 'ready',
  expires_at DATETIME NOT NULL,
  purged_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  hub_job_id VARCHAR(64) NULL,
  hub_report_id VARCHAR(64) NULL,
  idempotency_key VARCHAR(120) NULL,
  job_status VARCHAR(16) NULL,
  error_code VARCHAR(40) NULL,
  eta_seconds INT UNSIGNED NULL,
  completed_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_vehicle_reports_visit (tenant_id, visit_id),
  KEY idx_vehicle_reports_expiry (status, expires_at),
  CONSTRAINT fk_vreport_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_vreport_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE CASCADE,
  CONSTRAINT fk_vreport_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

