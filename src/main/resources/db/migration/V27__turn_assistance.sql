ALTER TABLE zincc.conversation_turn ADD COLUMN assistance text
 CHECK (assistance IN ('analysis','inventory','weather','research'));
