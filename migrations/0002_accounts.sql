-- Accounts. No passwords, no email addresses. subject is a hash of the number Google or Lichess gives someone, name is only what they chose
-- (for Lichess their public username), and a session is saved as a hash, so what's in here can't be used to log in.
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', PRIMARY KEY (provider, subject));
CREATE INDEX IF NOT EXISTS identities_user ON identities (user);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user);
CREATE TABLE IF NOT EXISTS saves (user TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}', changed INTEGER NOT NULL DEFAULT 0);
