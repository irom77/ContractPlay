-- Double-dummy metrics v2 judge the auction for each seat's partnership against par: auction_gap becomes the signed
-- point gap for that partnership (v1 stored |score - par| for every seat), with the IMPs and a category naming the
-- likely mistake. Existing rows stay v1 until an administrator refreshes the job's metrics from its stored baselines.
ALTER TABLE benchmark_dd_metrics ADD COLUMN metric_version TEXT NOT NULL DEFAULT 'dd-metrics-v1';
ALTER TABLE benchmark_dd_metrics ADD COLUMN auction_imps INTEGER;
ALTER TABLE benchmark_dd_metrics ADD COLUMN auction_category TEXT;
DROP INDEX benchmark_dd_metrics_profile;
CREATE INDEX benchmark_dd_metrics_profile ON benchmark_dd_metrics(profile_id, version, metric_version, finished_at DESC, baseline_id, table_index);
