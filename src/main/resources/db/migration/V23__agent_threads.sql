-- Immutable input at admission. A retry must never see a later conversation.
ALTER TABLE zincc.agent_run ADD COLUMN history text NOT NULL DEFAULT '' CHECK (length(history)<=6000);
CREATE INDEX agent_thread ON zincc.agent_run(workspace_id,actor_id,agent_id,version,created_at DESC)
 WHERE mode IN ('thread','compact','fresh');

CREATE TABLE zincc.run_trace (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 run_id uuid NOT NULL REFERENCES zincc.agent_run ON DELETE CASCADE,
 at_time timestamptz NOT NULL DEFAULT clock_timestamp(),
 step integer NOT NULL, event text NOT NULL CHECK(length(event)<=40)
);
CREATE INDEX run_trace_events ON zincc.run_trace(run_id,seq);
ALTER TABLE zincc.run_trace ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_run_trace ON zincc.run_trace TO zincc_reader USING (
 EXISTS(SELECT 1 FROM zincc.agent_run r WHERE r.id=run_id));
GRANT SELECT,INSERT ON zincc.run_trace TO zincc_reader;

-- Only lifecycle codes, never prompts, observations, provider IDs or results.
CREATE FUNCTION zincc.trace_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state THEN
   INSERT INTO zincc.run_trace(run_id,step,event) VALUES(NEW.id,NEW.steps,NEW.state);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION zincc.trace_transition() FROM PUBLIC;
CREATE TRIGGER trace_transition AFTER INSERT OR UPDATE OF state ON zincc.agent_run
 FOR EACH ROW EXECUTE FUNCTION zincc.trace_transition();
