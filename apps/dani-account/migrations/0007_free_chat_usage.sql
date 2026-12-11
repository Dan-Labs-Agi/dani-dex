-- Free chat is free for every login, and the free pool behind it is shared.
-- This counts what each account spends so one account cannot drain it.
CREATE TABLE IF NOT EXISTS free_chat_usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
