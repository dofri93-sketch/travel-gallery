CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, role TEXT DEFAULT '', ship TEXT DEFAULT '', ship_key TEXT DEFAULT '', line TEXT DEFAULT '', k_on TEXT DEFAULT '', k_off TEXT DEFAULT '', created INTEGER NOT NULL, seen INTEGER NOT NULL, hidden INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS users_token ON users(token_hash);
CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, req_by TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (a, b));
CREATE INDEX IF NOT EXISTS friends_b ON friends(b);
CREATE TABLE IF NOT EXISTS itins (ship_key TEXT NOT NULL, d TEXT NOT NULL, ship TEXT NOT NULL, port_k TEXT, port_name TEXT, cc TEXT, lat REAL, lon REAL, arr TEXT, dep TEXT, sea INTEGER DEFAULT 0, by_user TEXT, updated INTEGER NOT NULL, PRIMARY KEY (ship_key, d));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, pair TEXT NOT NULL, from_id TEXT NOT NULL, body TEXT NOT NULL, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_pair ON messages(pair, id);
CREATE TABLE IF NOT EXISTS reads (user_id TEXT NOT NULL, peer TEXT NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY (user_id, peer));
-- added 2026-12-12 (search): run once on databases created before this column existed
-- ALTER TABLE users ADD COLUMN hidden INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS itins_port ON itins(port_k, d);
CREATE INDEX IF NOT EXISTS users_ship ON users(ship_key);
