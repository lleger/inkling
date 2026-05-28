ALTER TABLE notes ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS note_ops (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  note_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  client_seq INTEGER NOT NULL,
  op_json TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_note_ops_note_revision ON note_ops(note_id, revision);
CREATE INDEX IF NOT EXISTS idx_note_ops_user_note ON note_ops(user_id, note_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_note_ops_client_seq ON note_ops(user_id, note_id, client_id, client_seq);
