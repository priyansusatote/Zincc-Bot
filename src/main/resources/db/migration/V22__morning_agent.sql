ALTER TABLE zincc.routine
    ADD COLUMN review_route text,
    ADD COLUMN review_binding text,
    ADD COLUMN github_target text,
    ADD CONSTRAINT morning_scope CHECK (
        (review_route IS NULL AND github_target IS NULL) OR
        (review_route IS NOT NULL AND package='briefing' AND trigger_kind='daily')
    );

ALTER TABLE zincc.routine_run
    ADD COLUMN review_claim uuid,
    ADD COLUMN review_until timestamptz,
    ADD COLUMN review_result text;
