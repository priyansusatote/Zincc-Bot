CREATE TABLE zincc.github_connection (
 workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 session_id text NOT NULL, account_id text NOT NULL,
 PRIMARY KEY(workspace_id,owner_id)
);
CREATE TABLE zincc.github_proposal (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 session_id text NOT NULL, repository text NOT NULL, title text NOT NULL, body text NOT NULL,
 state text NOT NULL DEFAULT 'preview' CHECK(state IN ('preview','submitted','complete')),
 url text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX github_proposal_owner ON zincc.github_proposal(workspace_id,owner_id,created_at DESC);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['github_connection','github_proposal'] LOOP
  EXECUTE format('ALTER TABLE zincc.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY member_access ON zincc.%I TO zincc_reader USING
    (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id))',t);
 END LOOP;
END $$;
-- PostgreSQL requires an update privilege on at least one column for SELECT FOR SHARE.
GRANT SELECT, INSERT, DELETE, UPDATE(account_id) ON zincc.github_connection TO zincc_reader;
GRANT SELECT, INSERT, UPDATE(state,url) ON zincc.github_proposal TO zincc_reader;
