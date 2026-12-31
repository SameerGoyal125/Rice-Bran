CREATE TABLE IF NOT EXISTS parties (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
);
-- Only typed-in values are stored; amounts are calculated in lib/calc.js
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY,
  party_id INTEGER NOT NULL REFERENCES parties(id),
  date TEXT NOT NULL,
  lot_no TEXT,
  bags REAL NOT NULL,
  weight REAL NOT NULL,          -- quintals
  bag_kg REAL NOT NULL,          -- bardana weight deducted per bag
  lab_name TEXT,
  retest_oil REAL,
  oil REAL,
  rate REAL,
  bag_rate REAL NOT NULL,        -- bardana rupees per bag
  ffa TEXT,
  ffa_cut REAL
);
CREATE INDEX IF NOT EXISTS sales_party ON sales(party_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  party_id INTEGER NOT NULL REFERENCES parties(id),
  date TEXT NOT NULL,
  particular TEXT,
  amount REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_party ON payments(party_id);
CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  since INTEGER NOT NULL
);
