CREATE TABLE IF NOT EXISTS referral_codes (user_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);

CREATE TABLE IF NOT EXISTS referrals (referred_id TEXT PRIMARY KEY, referrer_id TEXT NOT NULL, created_at INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS referrals_referrer ON referrals(referrer_id);

CREATE TABLE IF NOT EXISTS remote_invites (invite_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL, email TEXT, permanent INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, used_at INTEGER, revoked_at INTEGER, use_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS remote_invites_host ON remote_invites(host_id);

CREATE TABLE IF NOT EXISTS remote_members (membership_id TEXT PRIMARY KEY, host_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, UNIQUE(host_id, user_id));
