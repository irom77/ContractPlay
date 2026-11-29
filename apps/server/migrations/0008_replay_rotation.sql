ALTER TABLE archived_deals ADD COLUMN last_replayed_at INTEGER;
CREATE INDEX archived_deals_replay_rotation ON archived_deals(pool, last_replayed_at, first_played_at);
