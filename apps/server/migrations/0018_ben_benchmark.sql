-- A BEN profile, and a cohort with three of the Main cohort's bots, whose ratings put BEN's on the same scale. Main is unchanged.
-- Only where those bots exist. An admin starts its jobs.
INSERT INTO benchmark_profiles (id) SELECT 'ben'
  WHERE (SELECT COUNT(*) FROM benchmark_profile_versions WHERE profile_id IN ('kim', 'bea', 'sam') AND version = 'v2' AND retired_at IS NULL) = 3
  ON CONFLICT DO NOTHING;
INSERT INTO benchmark_profile_versions (profile_id, version, snapshot_json, created_at)
  SELECT 'ben', 'v1', '{"profileId":"ben","version":"v1","skill":"expert","aggression":"normal","biddingStyle":"SAYC","engineVersion":"ben-0.9.0.10"}', unixepoch() * 1000
  FROM benchmark_profiles WHERE id = 'ben'
  ON CONFLICT DO NOTHING;
INSERT INTO benchmark_cohorts (id, config_json, created_at, updated_at)
  SELECT 'ben-sayc', '{"name":"BEN","profiles":[{"profileId":"ben","version":"v1"},{"profileId":"kim","version":"v2"},{"profileId":"bea","version":"v2"},{"profileId":"sam","version":"v2"}],"boardCount":8,"maxTables":2,"biddingStyle":"SAYC","scoring":"imps","rotationSeed":20261231,"importId":null,"intervalMinutes":null}', unixepoch() * 1000, unixepoch() * 1000
  FROM benchmark_profiles WHERE id = 'ben'
  ON CONFLICT DO NOTHING;
