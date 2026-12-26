CREATE TABLE IF NOT EXISTS site_grants (
  email TEXT PRIMARY KEY, granted_by TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS site_sessions (
  hash TEXT PRIMARY KEY, email TEXT NOT NULL, csrf TEXT, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS site_sessions_expiry ON site_sessions(expires);
CREATE TABLE IF NOT EXISTS site_limits (
  bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL
);
