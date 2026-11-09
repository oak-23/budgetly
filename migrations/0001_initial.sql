PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remember_device INTEGER NOT NULL CHECK(remember_device IN (0, 1)),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE auth_attempts (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(key, window_start)
);
CREATE INDEX auth_attempts_expiry ON auth_attempts(window_start);

CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
  destination TEXT NOT NULL CHECK(length(destination) <= 120),
  currency TEXT NOT NULL CHECK(currency IN ('EUR', 'GBP', 'USD')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  budget_cents INTEGER CHECK(budget_cents IS NULL OR (typeof(budget_cents) = 'integer' AND budget_cents BETWEEN 0 AND 1000000000)),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  invite_token TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL,
  UNIQUE(trip_id, user_id),
  UNIQUE(id, trip_id)
);
CREATE INDEX members_trip ON members(trip_id);
CREATE INDEX members_user ON members(user_id);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  total_cents INTEGER NOT NULL CHECK(typeof(total_cents) = 'integer' AND total_cents BETWEEN 1 AND 1000000000),
  category TEXT NOT NULL CHECK(category IN ('food','stay','transport','activities','shopping','other')),
  date TEXT NOT NULL,
  notes TEXT NOT NULL CHECK(length(notes) <= 4000),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  write_token TEXT NOT NULL,
  UNIQUE(id, trip_id)
);
CREATE INDEX expenses_trip ON expenses(trip_id, date);

CREATE TABLE expense_payments (
  expense_id TEXT NOT NULL,
  trip_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 1000000000),
  PRIMARY KEY(expense_id, member_id),
  FOREIGN KEY(expense_id, trip_id) REFERENCES expenses(id, trip_id) ON DELETE CASCADE,
  FOREIGN KEY(member_id, trip_id) REFERENCES members(id, trip_id)
);
CREATE INDEX payments_trip ON expense_payments(trip_id);

CREATE TABLE expense_shares (
  expense_id TEXT NOT NULL,
  trip_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 0 AND 1000000000),
  PRIMARY KEY(expense_id, member_id),
  FOREIGN KEY(expense_id, trip_id) REFERENCES expenses(id, trip_id) ON DELETE CASCADE,
  FOREIGN KEY(member_id, trip_id) REFERENCES members(id, trip_id)
);
CREATE INDEX shares_trip ON expense_shares(trip_id);

CREATE TABLE settlements (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_member_id TEXT NOT NULL,
  to_member_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents) = 'integer' AND amount_cents BETWEEN 1 AND 1000000000),
  date TEXT NOT NULL,
  notes TEXT NOT NULL CHECK(length(notes) <= 2000),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  CHECK(from_member_id <> to_member_id),
  FOREIGN KEY(from_member_id, trip_id) REFERENCES members(id, trip_id),
  FOREIGN KEY(to_member_id, trip_id) REFERENCES members(id, trip_id)
);
CREATE INDEX settlements_trip ON settlements(trip_id, date);

-- Every snapshot-affecting write changes the database-backed cache generation.
CREATE TRIGGER trips_updated AFTER UPDATE OF name, destination, currency, start_date, end_date, budget_cents ON trips BEGIN
  UPDATE trips SET version = version + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER members_inserted AFTER INSERT ON members BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER members_updated AFTER UPDATE ON members BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER members_deleted AFTER DELETE ON members BEGIN UPDATE trips SET version = version + 1 WHERE id = OLD.trip_id; END;
CREATE TRIGGER expenses_inserted AFTER INSERT ON expenses BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER expenses_updated AFTER UPDATE ON expenses BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER expenses_deleted AFTER DELETE ON expenses BEGIN UPDATE trips SET version = version + 1 WHERE id = OLD.trip_id; END;
CREATE TRIGGER payments_inserted AFTER INSERT ON expense_payments BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER payments_updated AFTER UPDATE ON expense_payments BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER payments_deleted AFTER DELETE ON expense_payments BEGIN UPDATE trips SET version = version + 1 WHERE id = OLD.trip_id; END;
CREATE TRIGGER shares_inserted AFTER INSERT ON expense_shares BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER shares_updated AFTER UPDATE ON expense_shares BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER shares_deleted AFTER DELETE ON expense_shares BEGIN UPDATE trips SET version = version + 1 WHERE id = OLD.trip_id; END;
CREATE TRIGGER settlements_inserted AFTER INSERT ON settlements BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER settlements_updated AFTER UPDATE ON settlements BEGIN UPDATE trips SET version = version + 1 WHERE id = NEW.trip_id; END;
CREATE TRIGGER settlements_deleted AFTER DELETE ON settlements BEGIN UPDATE trips SET version = version + 1 WHERE id = OLD.trip_id; END;
