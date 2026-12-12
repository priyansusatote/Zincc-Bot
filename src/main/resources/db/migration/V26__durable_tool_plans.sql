CREATE TABLE zincc.tool_plan (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 state text NOT NULL CHECK(state IN ('queued','running','waiting','continued','completed','stopped')),
 payload text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tool_plan_owner ON zincc.tool_plan(workspace_id,owner_id,created_at DESC);
CREATE INDEX tool_plan_dispatch ON zincc.tool_plan(created_at) WHERE state='queued';
ALTER TABLE zincc.tool_plan ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_plan ON zincc.tool_plan TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT,INSERT,UPDATE(state,payload) ON zincc.tool_plan TO zincc_reader;
ALTER TABLE zincc.tool_ticket ADD COLUMN plan_id uuid REFERENCES zincc.tool_plan;
GRANT UPDATE(plan_id) ON zincc.tool_ticket TO zincc_reader;
CREATE FUNCTION zincc.pending_tool_work() RETURNS TABLE(workspace_id uuid,owner_id uuid,id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.workspace_id,p.owner_id,p.id FROM zincc.tool_plan p
 JOIN zincc.workspace_membership m ON m.workspace_id=p.workspace_id AND m.principal_id=p.owner_id
 WHERE p.state='queued' ORDER BY p.created_at LIMIT 32
$$;
REVOKE ALL ON FUNCTION zincc.pending_tool_work() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zincc.pending_tool_work() TO zincc_reader;
