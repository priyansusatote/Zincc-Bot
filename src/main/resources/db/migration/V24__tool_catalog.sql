CREATE TABLE zincc.tool_link (
 workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 app text NOT NULL, session_id text NOT NULL UNIQUE, account_id text NOT NULL,
 PRIMARY KEY(workspace_id,owner_id,app)
);
CREATE TABLE zincc.tool_ticket (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 app text NOT NULL, slug text NOT NULL, digest text NOT NULL,
 state text NOT NULL DEFAULT 'preview' CHECK(state IN ('preview','submitted','completed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tool_ticket_owner ON zincc.tool_ticket(workspace_id,owner_id,created_at DESC);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tool_link','tool_ticket'] LOOP
  EXECUTE format('ALTER TABLE zincc.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY private_tools ON zincc.%I TO zincc_reader USING
    (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id))',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,DELETE,UPDATE(account_id) ON zincc.tool_link TO zincc_reader;
GRANT SELECT,INSERT,UPDATE(state) ON zincc.tool_ticket TO zincc_reader;
