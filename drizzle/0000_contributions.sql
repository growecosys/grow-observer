CREATE TABLE wallet_challenges (
  nonce TEXT PRIMARY KEY,
  wallet TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE profiles (
  wallet TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  wallet TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE contributions (
  id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL REFERENCES profiles(wallet),
  page_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  body TEXT NOT NULL,
  links TEXT NOT NULL,
  image_type TEXT,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending'
);
--> statement-breakpoint
CREATE INDEX contributions_review_queue ON contributions(state, created_at, id);
--> statement-breakpoint
CREATE INDEX contributions_wallet_time ON contributions(wallet, created_at);
--> statement-breakpoint
CREATE TABLE reviews (
  contribution_id TEXT PRIMARY KEY REFERENCES contributions(id),
  report TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

