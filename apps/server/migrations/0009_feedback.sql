CREATE TABLE feedback_reports (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'enhancement')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  diagnostics_json TEXT NOT NULL CHECK (json_valid(diagnostics_json)),
  screenshot_data_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX feedback_reports_created ON feedback_reports(created_at DESC, id DESC);
