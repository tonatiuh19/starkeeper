-- VinAudit title-history lookups sit beside BAR. BAR stays the Smog Check record.
ALTER TABLE lookup_log
  MODIFY provider ENUM('bar', 'autocheck', 'vinaudit') NOT NULL;
