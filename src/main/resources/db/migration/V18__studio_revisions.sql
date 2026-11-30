CREATE TABLE zincc.studio_revision (
 workspace_id uuid NOT NULL REFERENCES zincc.workspace,
 owner_id uuid NOT NULL REFERENCES zincc.principal,
 project uuid NOT NULL, revision integer NOT NULL CHECK(revision BETWEEN 1 AND 256),
 source jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,owner_id,project,revision)
);
ALTER TABLE zincc.studio_revision ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_private ON zincc.studio_revision TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS
   (SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT, INSERT ON zincc.studio_revision TO zincc_reader;

CREATE TABLE zincc.studio_release (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
 project uuid NOT NULL, revision integer NOT NULL, page text NOT NULL,
 FOREIGN KEY(workspace_id,owner_id,project,revision)
 REFERENCES zincc.studio_revision(workspace_id,owner_id,project,revision),
 UNIQUE(workspace_id,owner_id,project,revision)
);
ALTER TABLE zincc.studio_release ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_read_release ON zincc.studio_release FOR SELECT TO zincc_reader
 USING(workspace_id=zincc.active_workspace() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
CREATE POLICY studio_publish ON zincc.studio_release FOR INSERT TO zincc_reader
 WITH CHECK(workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
CREATE POLICY studio_unpublish ON zincc.studio_release FOR DELETE TO zincc_reader
 USING(workspace_id=zincc.active_workspace() AND owner_id=zincc.actor());
GRANT SELECT,INSERT,DELETE ON zincc.studio_release TO zincc_reader;

CREATE TABLE zincc.studio_generation (
 workspace_id uuid NOT NULL, owner_id uuid NOT NULL, id uuid NOT NULL,
 receipt jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,owner_id,id)
);
ALTER TABLE zincc.studio_generation ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_generation_private ON zincc.studio_generation TO zincc_reader
 USING(workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT,INSERT ON zincc.studio_generation TO zincc_reader;
ALTER TABLE zincc.studio_revision ADD COLUMN generation uuid,
 ADD FOREIGN KEY(workspace_id,owner_id,generation) REFERENCES zincc.studio_generation(workspace_id,owner_id,id);

CREATE TABLE zincc.studio_render (
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,project uuid NOT NULL,revision integer NOT NULL,
 profile text NOT NULL,attempt uuid NOT NULL,state text NOT NULL CHECK(state IN ('queued','complete','cancelled','failed')),
 result bytea,PRIMARY KEY(workspace_id,owner_id,project,revision,profile),
 FOREIGN KEY(workspace_id,owner_id,project,revision) REFERENCES zincc.studio_revision(workspace_id,owner_id,project,revision)
);
ALTER TABLE zincc.studio_render ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_render_private ON zincc.studio_render TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT,INSERT,UPDATE(attempt,state,result) ON zincc.studio_render TO zincc_reader;

CREATE TABLE zincc.studio_approval (
 workspace_id uuid NOT NULL,owner_id uuid NOT NULL,project uuid NOT NULL,revision integer NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,owner_id,project,revision),
 FOREIGN KEY(workspace_id,owner_id,project,revision) REFERENCES zincc.studio_revision(workspace_id,owner_id,project,revision)
);
ALTER TABLE zincc.studio_approval ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_signoff ON zincc.studio_approval TO zincc_reader
 USING(workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS(SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT,INSERT ON zincc.studio_approval TO zincc_reader;
