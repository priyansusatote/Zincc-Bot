ALTER TABLE zincc.conversation_turn ADD COLUMN progress text NOT NULL DEFAULT '' CHECK(length(progress)<=1024);
GRANT UPDATE(progress) ON zincc.conversation_turn TO zincc_reader;
