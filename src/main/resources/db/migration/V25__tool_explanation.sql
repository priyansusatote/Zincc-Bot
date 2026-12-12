ALTER TABLE zincc.tool_ticket ADD COLUMN explanation_claimed boolean NOT NULL DEFAULT false;
GRANT UPDATE(explanation_claimed) ON zincc.tool_ticket TO zincc_reader;
