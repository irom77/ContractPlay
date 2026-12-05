CREATE TABLE player_rating_results (
  session_id TEXT PRIMARY KEY,
  format TEXT NOT NULL CHECK (format IN ('rubber', 'duplicate')),
  completed_at INTEGER NOT NULL CHECK (completed_at >= 0),
  algorithm_version TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  writer_token TEXT NOT NULL UNIQUE
);
CREATE INDEX player_rating_results_history ON player_rating_results(completed_at DESC, session_id);

CREATE TABLE player_rating_snapshots (
  result_id TEXT NOT NULL REFERENCES player_rating_results(session_id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  rating REAL NOT NULL,
  deviation REAL NOT NULL,
  volatility REAL NOT NULL,
  sessions_played INTEGER NOT NULL,
  rubber_sessions INTEGER NOT NULL,
  duplicate_sessions INTEGER NOT NULL,
  eligible INTEGER NOT NULL CHECK (eligible IN (0, 1)),
  algorithm_version TEXT NOT NULL,
  rated_at INTEGER NOT NULL,
  PRIMARY KEY (result_id, account_id)
);
CREATE INDEX player_rating_snapshots_latest ON player_rating_snapshots(account_id, rated_at DESC, result_id);
