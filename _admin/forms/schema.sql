CREATE TABLE config (
  id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, draft TEXT NOT NULL,
  live INTEGER NOT NULL, paused INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE versions (revision INTEGER PRIMARY KEY, definition TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE inquiries (
  id TEXT PRIMARY KEY, version INTEGER NOT NULL REFERENCES versions(revision), created INTEGER NOT NULL,
  fingerprint TEXT NOT NULL, payload TEXT NOT NULL, challenge TEXT UNIQUE
);
CREATE TABLE inquiry_mail (
  entry TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL, state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, PRIMARY KEY(entry,recipient)
);
CREATE INDEX expiry ON inquiries(created);
CREATE INDEX pending ON inquiry_mail(state,due);
