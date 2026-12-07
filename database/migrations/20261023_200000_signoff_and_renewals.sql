-- Station results stay unofficial. A model year before 1976 has no BAR-97 or OIS type.
-- Registration notices capture a DMV renewal (STAR vs Smog Check) and schedule a reminder.

ALTER TABLE inspections
  MODIFY test_type ENUM('BAR-97','OIS') NULL;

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
