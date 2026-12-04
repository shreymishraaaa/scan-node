-- Add public attendee signup support to an existing ScanNode database.
CREATE TABLE IF NOT EXISTS attendee_signup_codes (
  email CITEXT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  password_hash TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendee_signup_codes_expires_at
  ON attendee_signup_codes (expires_at);
