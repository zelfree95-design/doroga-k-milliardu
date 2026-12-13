CREATE TABLE IF NOT EXISTS scores (
    board TEXT NOT NULL,
    player_key TEXT NOT NULL,
    name TEXT NOT NULL,
    value INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (board, player_key)
);

CREATE INDEX IF NOT EXISTS idx_scores_board_value ON scores (board, value DESC);

CREATE TABLE IF NOT EXISTS ips (
    ip_hash TEXT NOT NULL PRIMARY KEY,
    first_seen INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS counters (
    name TEXT NOT NULL PRIMARY KEY,
    value INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS funnel_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    session_id TEXT NOT NULL,
    player_key TEXT NOT NULL,
    event TEXT NOT NULL,
    mode TEXT NOT NULL,
    platform TEXT NOT NULL,
    ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_funnel_day_event ON funnel_events (day, event);
