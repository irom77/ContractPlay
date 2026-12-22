-- Engine contractplay-bots-v2: Expert profiles play as online Expert bots do since 0.1.66. The service runs only the
-- current engine, so every active v1 profile gets a v2 of the same bot, active cohorts move to the v2 profiles, and v1
-- is retired. Its results, ratings and replays stay. v2 ratings start afresh.
INSERT INTO benchmark_profile_versions (profile_id, version, snapshot_json, created_at)
  SELECT profile_id, 'v2', json_set(snapshot_json, '$.version', 'v2', '$.engineVersion', 'contractplay-bots-v2'), unixepoch() * 1000
  FROM benchmark_profile_versions
  WHERE version = 'v1' AND retired_at IS NULL AND json_extract(snapshot_json, '$.engineVersion') = 'contractplay-bots-v1'
  ON CONFLICT DO NOTHING;
UPDATE benchmark_cohorts SET updated_at = unixepoch() * 1000, config_json = json_set(config_json, '$.profiles', json((
  SELECT json_group_array(json(entry)) FROM (
    SELECT CASE WHEN next.version IS NULL THEN member.value ELSE json_set(member.value, '$.version', 'v2') END AS entry
    FROM json_each(config_json, '$.profiles') AS member
    LEFT JOIN benchmark_profile_versions next ON next.profile_id = json_extract(member.value, '$.profileId')
      AND next.version = 'v2' AND json_extract(member.value, '$.version') = 'v1'
    ORDER BY CAST(member.key AS INTEGER)
  ))))
  WHERE retired_at IS NULL;
UPDATE benchmark_profile_versions SET retired_at = unixepoch() * 1000
  WHERE version = 'v1' AND retired_at IS NULL AND json_extract(snapshot_json, '$.engineVersion') = 'contractplay-bots-v1';
