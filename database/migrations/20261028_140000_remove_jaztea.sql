-- Jaztea was a placeholder station. The licensed shops are Pomona, Ontario, and Highland.

UPDATE visits
   SET star_destination_tenant_id = NULL
 WHERE star_destination_tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');

DELETE FROM receipt_lines WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM visit_photos WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM inspection_history WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM inspections WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM lookup_log WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM receipts WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM registration_notices WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM reminders WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM audit_log WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM cash_closes WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM time_punches WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM visits WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM vehicles WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM customers WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM location_assignments
 WHERE location_id IN (SELECT id FROM locations WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea'))
    OR membership_id IN (SELECT id FROM tenant_memberships WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea'));
DELETE FROM locations WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM tenant_memberships WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'jaztea');
DELETE FROM tenants WHERE slug = 'jaztea';
