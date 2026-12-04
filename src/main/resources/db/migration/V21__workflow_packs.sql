CREATE TABLE zincc.workflow_case (
 workspace_id uuid NOT NULL REFERENCES zincc.workspace, owner_id uuid NOT NULL REFERENCES zincc.principal,
 id uuid NOT NULL, pack text NOT NULL, reference text NOT NULL, fields jsonb NOT NULL,
 summary text NOT NULL, state text NOT NULL DEFAULT 'prepared'
 CHECK(state IN ('prepared','recorded','attested','withdrawn','checking','verified','reserved','cancelled')),
 provider_target text NOT NULL DEFAULT '',
 receipt text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,owner_id,id), UNIQUE(workspace_id,owner_id,pack,reference)
);
ALTER TABLE zincc.workflow_case ENABLE ROW LEVEL SECURITY;
CREATE POLICY workflow_private ON zincc.workflow_case TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND owner_id=zincc.actor() AND EXISTS
  (SELECT 1 FROM zincc.workspace w WHERE w.id=workspace_id));
GRANT SELECT,INSERT,UPDATE(state,receipt,provider_target) ON zincc.workflow_case TO zincc_reader;
CREATE INDEX workflow_recent ON zincc.workflow_case(workspace_id,owner_id,created_at DESC,id);

CREATE TABLE zincc.workflow_offer (
 workspace_id uuid NOT NULL REFERENCES zincc.workspace, id uuid NOT NULL, itinerary text NOT NULL,
 currency text NOT NULL, price numeric NOT NULL CHECK(price>=0), terms text NOT NULL,
 expires_at timestamptz NOT NULL, capacity int NOT NULL CHECK(capacity BETWEEN 1 AND 1000),
 available int NOT NULL CHECK(available BETWEEN 0 AND capacity), PRIMARY KEY(workspace_id,id)
);
ALTER TABLE zincc.workflow_offer ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_offers ON zincc.workflow_offer FOR SELECT TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND EXISTS(SELECT 1 FROM zincc.workspace WHERE id=workspace_id));
CREATE POLICY owner_create_offer ON zincc.workflow_offer FOR INSERT TO zincc_reader WITH CHECK
 (workspace_id=zincc.active_workspace() AND EXISTS(SELECT 1 FROM zincc.workspace_membership m WHERE m.workspace_id=workflow_offer.workspace_id AND role='owner'));
CREATE POLICY member_reserve_offer ON zincc.workflow_offer FOR UPDATE TO zincc_reader USING
 (workspace_id=zincc.active_workspace() AND EXISTS(SELECT 1 FROM zincc.workspace WHERE id=workspace_id));
GRANT SELECT,INSERT,UPDATE(available) ON zincc.workflow_offer TO zincc_reader;
