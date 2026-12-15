-- Add a payload fingerprint so idempotency keys cannot silently replay changed imports.
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS request_fingerprint text NOT NULL DEFAULT '';
