-- Additive. Keep the inquiry schema and retention job independent.
CREATE TABLE IF NOT EXISTS website_draft (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision TEXT NOT NULL, sha TEXT NOT NULL, data TEXT,
  state TEXT NOT NULL CHECK(state IN ('draft','queued','committed','rejected','empty')),
  reviewer TEXT, preview TEXT, expires INTEGER, digest TEXT, commit_id TEXT
);
CREATE TABLE IF NOT EXISTS website_history (
  revision TEXT PRIMARY KEY, actor TEXT NOT NULL, approved INTEGER NOT NULL,
  sha TEXT NOT NULL, commit_id TEXT
);
