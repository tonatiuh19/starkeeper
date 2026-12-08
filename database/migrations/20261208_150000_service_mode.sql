-- Per-shop wording and fail reasons. 'safety' shows vehicle safety inspection copy (temporary, during AutoCheck approval).
ALTER TABLE tenants ADD COLUMN service_mode ENUM('smog','safety') NOT NULL DEFAULT 'smog';
ALTER TABLE inspections
  MODIFY fail_reason ENUM('emissions','visual','functional','obd','other','brakes','lamps','tires','steering') NULL;
