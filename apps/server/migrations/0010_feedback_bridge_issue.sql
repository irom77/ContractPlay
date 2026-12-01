CREATE TABLE feedback_reports_new (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'enhancement', 'bridge_issue')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  diagnostics_json TEXT NOT NULL CHECK (json_valid(diagnostics_json)),
  screenshot_data_url TEXT,
  created_at INTEGER NOT NULL
);

INSERT INTO feedback_reports_new (id, kind, title, description, diagnostics_json, screenshot_data_url, created_at)
SELECT id, kind, title, description, diagnostics_json, screenshot_data_url, created_at FROM feedback_reports;

DROP TABLE feedback_reports;
ALTER TABLE feedback_reports_new RENAME TO feedback_reports;
CREATE INDEX feedback_reports_created ON feedback_reports(created_at DESC, id DESC);
