CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,            -- "facebook:<page_id>" ou "instagram:<ig_user_id>"
  network TEXT NOT NULL,
  external_id TEXT NOT NULL,
  name TEXT NOT NULL,
  username TEXT,
  picture TEXT,
  access_token TEXT NOT NULL,
  api TEXT NOT NULL DEFAULT 'facebook', -- facebook = via Página; instagram = Login do Instagram
  token_expires_at INTEGER,
  status TEXT NOT NULL DEFAULT 'ok', -- ok | erro
  last_error TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS client_accounts (
  board_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  PRIMARY KEY (board_id, account_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  trello_card_id TEXT,
  title TEXT NOT NULL,
  scheduled_at INTEGER NOT NULL,  -- epoch ms
  format TEXT NOT NULL,           -- reels | post | carrossel | story
  caption TEXT NOT NULL DEFAULT '',
  media TEXT NOT NULL,            -- JSON [{key, kind}]
  cover_key TEXT,
  trello_done INTEGER NOT NULL DEFAULT 0,
  media_deleted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_board ON posts(board_id, scheduled_at);

CREATE TABLE IF NOT EXISTS targets (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  network TEXT NOT NULL,
  status TEXT NOT NULL,           -- agendado | preparando | pronto | publicando | publicado | falhou | verificar | cancelado
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  state TEXT,                     -- JSON com ids de containers etc.
  remote_id TEXT,
  permalink TEXT,
  last_error TEXT,
  late_alerted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS targets_status ON targets(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS targets_post ON targets(post_id);
