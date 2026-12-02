ALTER TABLE zincc.runner ADD COLUMN paint boolean NOT NULL DEFAULT false;
ALTER TABLE zincc.runner_job DROP CONSTRAINT runner_job_kind_check;
ALTER TABLE zincc.runner_job ADD CHECK (kind IN ('inventory','browser','paint'));
ALTER TABLE zincc.runner_job ADD CHECK (kind <> 'paint' OR state <> 'complete' OR (result IS NOT NULL AND result = 1));
