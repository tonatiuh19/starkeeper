-- Seed shop profiles after the Highland columns exist. TiDB rejects DML that
-- references new columns in the same script as the ALTER.

UPDATE tenants
   SET enforce_close = 1, opens_at = '08:00:00', closes_at = '18:00:00', shop_type = 'star'
 WHERE slug = 'jaztea';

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
