-- Relay traffic of table calls, kept inside Cloudflare's monthly free allowance. GB are 10^9 bytes; months are UTC.
CREATE TABLE call_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  limit_gb INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0
);
INSERT INTO call_settings (id, limit_gb) VALUES (1, 1000);
CREATE TABLE call_usage (
  month TEXT PRIMARY KEY,
  estimated_bytes INTEGER NOT NULL DEFAULT 0,
  measured_bytes INTEGER,
  measured_at INTEGER,
  -- The estimate when Cloudflare's count was read, so later traffic can be added to that count.
  estimated_at_measure INTEGER NOT NULL DEFAULT 0,
  checked_at INTEGER NOT NULL DEFAULT 0,
  -- A higher limit an admin set for this month only.
  raised_gb INTEGER,
  -- The highest level admins were emailed about.
  alerted INTEGER NOT NULL DEFAULT 0
);
-- Calls in progress; since is when their traffic was last added to call_usage.
CREATE TABLE active_calls (
  table_id TEXT PRIMARY KEY,
  people INTEGER NOT NULL,
  since INTEGER NOT NULL
);
