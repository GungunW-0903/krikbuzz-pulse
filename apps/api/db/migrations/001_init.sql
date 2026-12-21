-- Krikbuzz Live — Stadium Radio (Phase 1 Schema)
-- 6 core normalized tables + push_subscriptions (Supabase / PostgreSQL compatible)

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  venue          TEXT NOT NULL,
  team_a         TEXT NOT NULL,
  team_a_short   TEXT NOT NULL,
  team_b         TEXT NOT NULL,
  team_b_short   TEXT NOT NULL,
  overs_limit    INT NOT NULL DEFAULT 20 CHECK (overs_limit BETWEEN 1 AND 50),
  current_cycle  INT NOT NULL DEFAULT 1,
  -- Strictly monotonic sequence number FOREVER across looping demo cycles
  last_seq       INT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'innings_break', 'completed')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS balls (
  id                 TEXT PRIMARY KEY,
  match_id           TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq                INT NOT NULL,
  cycle              INT NOT NULL DEFAULT 1,
  innings            INT NOT NULL CHECK (innings IN (1, 2)),
  over_num           INT NOT NULL,
  ball_in_over       INT NOT NULL,
  legal_balls_after  INT NOT NULL,
  batting_team       TEXT NOT NULL,
  bowling_team       TEXT NOT NULL,
  striker            TEXT NOT NULL,
  non_striker        TEXT NOT NULL,
  bowler             TEXT NOT NULL,
  runs_off_bat       INT NOT NULL DEFAULT 0,
  extras             INT NOT NULL DEFAULT 0,
  extra_type         TEXT CHECK (extra_type IN ('wide', 'noball')),
  total_runs         INT NOT NULL,
  is_legal           BOOLEAN NOT NULL DEFAULT TRUE,
  is_wicket          BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_type        TEXT CHECK (wicket_type IN ('bowled', 'caught', 'lbw', 'run_out', 'stumped')),
  dismissed_player   TEXT,
  is_free_hit        BOOLEAN NOT NULL DEFAULT FALSE,
  label              TEXT NOT NULL,
  commentary         TEXT,
  commentary_source  TEXT NOT NULL DEFAULT 'pending' CHECK (commentary_source IN ('llm', 'fallback', 'cache', 'pending')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, seq)
);

-- Composite index powering zero-gap WS reconnect replay: WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC
CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_seq ON balls (match_id, cycle, seq ASC);

CREATE TABLE IF NOT EXISTS predictions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id     TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings      INT NOT NULL CHECK (innings IN (1, 2)),
  over_num     INT NOT NULL,
  cycle        INT NOT NULL DEFAULT 1,
  bucket       TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_runs  INT,
  points       INT,
  settled_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Enforces one prediction per fan per over at the database layer (concurrent double-submit -> 409!)
  UNIQUE (user_id, match_id, innings, over_num)
);

CREATE INDEX IF NOT EXISTS idx_predictions_match_settle ON predictions (match_id, cycle, innings, over_num) WHERE settled_at IS NULL;

CREATE TABLE IF NOT EXISTS chat_messages (
  id          TEXT PRIMARY KEY,
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name   TEXT NOT NULL,
  user_role   TEXT NOT NULL DEFAULT 'fan' CHECK (user_role IN ('fan', 'admin')),
  text        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id          TEXT PRIMARY KEY,
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle       INT NOT NULL,
  innings     INT NOT NULL CHECK (innings IN (1, 2)),
  headline    TEXT NOT NULL,
  highlights  JSONB NOT NULL,
  source      TEXT NOT NULL DEFAULT 'fallback' CHECK (source IN ('llm', 'fallback')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, cycle, innings)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
