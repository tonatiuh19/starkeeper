-- PINs belong to one shop membership, not the global user.
-- An owner of one shop must not be able to overwrite a PIN used at another shop.
ALTER TABLE tenant_memberships ADD COLUMN pin_hash VARCHAR(128) NULL;
ALTER TABLE tenant_memberships ADD COLUMN pin_salt VARCHAR(32) NULL;

UPDATE tenant_memberships m
  JOIN users u ON u.id = m.user_id
   SET m.pin_hash = u.pin_hash, m.pin_salt = u.pin_salt
 WHERE u.pin_hash IS NOT NULL AND m.pin_hash IS NULL;

-- Shared attempt counter for OTP and PIN limits. Serverless instances do not share memory.
CREATE TABLE IF NOT EXISTS auth_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  scope VARCHAR(32) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_auth_attempts_lookup (scope, subject, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
