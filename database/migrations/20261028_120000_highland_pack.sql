-- Highland pack: shop profile, PIN, no-sale, STAR runs, invoices, BAR/AutoCheck log.

ALTER TABLE tenants
  ADD COLUMN shop_type ENUM('star','non_star') NOT NULL DEFAULT 'star',
  ADD COLUMN ard_number VARCHAR(32) NULL,
  ADD COLUMN bar_station_url VARCHAR(255) NULL,
  ADD COLUMN opens_at TIME NULL,
  ADD COLUMN closes_at TIME NULL,
  ADD COLUMN no_sale_daily_limit INT NOT NULL DEFAULT 3,
  ADD COLUMN enforce_close TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE users
  ADD COLUMN pin_hash VARCHAR(128) NULL,
  ADD COLUMN pin_salt VARCHAR(32) NULL;

ALTER TABLE visits
  ADD COLUMN station_requirement ENUM('star','smog') NULL,
  ADD COLUMN risk_level VARCHAR(16) NULL,
  ADD COLUMN risk_flags JSON NULL,
  ADD COLUMN star_destination_tenant_id INT UNSIGNED NULL,
  ADD COLUMN driver_user_id INT UNSIGNED NULL,
  ADD COLUMN departed_at DATETIME NULL,
  ADD COLUMN returned_at DATETIME NULL,
  ADD COLUMN customer_told TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN no_sale_reason ENUM('price','left','not_ready','return_later','other_shop','sent_to_star','other') NULL,
  ADD COLUMN no_sale_note VARCHAR(500) NULL,
  ADD COLUMN no_sale_return_on DATE NULL,
  ADD COLUMN no_sale_by INT UNSIGNED NULL,
  ADD COLUMN no_sale_at DATETIME NULL,
  ADD COLUMN after_hours TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN repeat_vin TINYINT(1) NOT NULL DEFAULT 0,
  ADD KEY idx_visits_actor (tenant_id, checked_in_by, status);

ALTER TABLE visits
  ADD CONSTRAINT fk_visits_star_dest FOREIGN KEY (star_destination_tenant_id) REFERENCES tenants (id) ON DELETE SET NULL;

ALTER TABLE visits
  ADD CONSTRAINT fk_visits_driver FOREIGN KEY (driver_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE visits
  ADD CONSTRAINT fk_visits_nosale FOREIGN KEY (no_sale_by) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE inspections
  ADD COLUMN fail_reason ENUM('emissions','visual','functional','obd','other') NULL,
  ADD COLUMN retest_at DATETIME NULL,
  ADD COLUMN retest_notes VARCHAR(500) NULL;

ALTER TABLE receipts
  ADD COLUMN payment_method ENUM('card','cash') NULL,
  ADD COLUMN approval_status ENUM('none','pending','approved','rejected') NOT NULL DEFAULT 'none',
  ADD COLUMN approval_reason VARCHAR(255) NULL,
  ADD COLUMN approved_by INT UNSIGNED NULL,
  ADD COLUMN approved_at DATETIME NULL;

ALTER TABLE registration_notices
  ADD COLUMN renewal_id VARCHAR(32) NULL;

CREATE TABLE IF NOT EXISTS receipt_lines (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  receipt_id INT UNSIGNED NOT NULL,
  kind ENUM('smog','certificate','repair','discount') NOT NULL,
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
  provider ENUM('bar','autocheck') NOT NULL,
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
