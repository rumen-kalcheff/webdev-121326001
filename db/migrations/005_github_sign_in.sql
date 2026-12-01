-- Sign in with GitHub: the provider's id of a linked account, and no password for an
-- account that was created by signing in with GitHub.
ALTER TABLE users ADD COLUMN github_id TEXT UNIQUE;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
