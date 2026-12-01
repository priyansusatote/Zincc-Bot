\set ON_ERROR_STOP on
-- For FIRST provisioning. Repeated identity registration fails and rolls back the entire transaction.
BEGIN;
INSERT INTO zincc.principal DEFAULT VALUES RETURNING id AS principal \gset
INSERT INTO zincc.oidc_identity(issuer,subject,principal_id) VALUES (:'issuer', :'subject', :'principal');
INSERT INTO zincc.organization DEFAULT VALUES RETURNING id AS organization \gset
INSERT INTO zincc.workspace(organization_id,display_name) VALUES (:'organization', :'name') RETURNING id AS workspace \gset
INSERT INTO zincc.workspace_membership VALUES (:'workspace', :'principal','owner');
COMMIT;
SELECT :'workspace' AS workspace_id, :'principal' AS principal_id;
