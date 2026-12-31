-- User-written notes that can optionally be included in emails and PDF reports.
-- Separate from `notes`, which scanning and rescanning overwrite.
ALTER TABLE offerings ADD COLUMN IF NOT EXISTS report_notes TEXT;
