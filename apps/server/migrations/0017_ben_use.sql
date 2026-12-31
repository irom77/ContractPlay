-- When a person's bots last asked BEN, to within half a minute. Benchmarks share BEN's one server and wait their turn.
CREATE TABLE ben_use (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  people_at INTEGER NOT NULL
);
