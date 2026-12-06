-- Stable opaque identifiers for public leaderboard details; account IDs stay private.
CREATE TABLE account_public_player_ids (
  account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  public_id TEXT NOT NULL UNIQUE
);

INSERT INTO account_public_player_ids (account_id, public_id)
SELECT id, lower(hex(randomblob(16))) FROM accounts;

CREATE TRIGGER account_public_player_id_after_insert
AFTER INSERT ON accounts
BEGIN
  INSERT INTO account_public_player_ids (account_id, public_id)
  VALUES (NEW.id, lower(hex(randomblob(16))));
END;
