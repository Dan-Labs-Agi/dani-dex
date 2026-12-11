-- Model 2's daily allowance, one row per account per day. The pool itself keeps no user data.
CREATE TABLE IF NOT EXISTS free_pool_usage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);
