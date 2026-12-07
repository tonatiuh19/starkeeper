-- The counter and the technician are one floor role. A manager stays on one shop.

UPDATE tenant_memberships SET role = 'technician' WHERE role = 'counter';
