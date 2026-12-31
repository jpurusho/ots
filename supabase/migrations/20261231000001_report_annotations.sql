-- Text typed on the Reports page that persists between sessions.
-- key is 'sunday:YYYY-MM-DD' (reason for a missing Sunday) or 'period:<period>' (note for a report).
CREATE TABLE IF NOT EXISTS report_annotations (
  key TEXT PRIMARY KEY,
  note TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE report_annotations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage report annotations" ON report_annotations;
CREATE POLICY "Authenticated users can manage report annotations"
  ON report_annotations FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON public.report_annotations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.report_annotations TO authenticated;
