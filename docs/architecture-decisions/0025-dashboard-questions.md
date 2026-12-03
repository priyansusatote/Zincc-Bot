# 0025 · Answer questions about one saved dashboard revision

Accepted for the workbench on 3 December 2026.

Users need to ask about the report they are viewing. Two tabs can show different reports, and a filter can change during inference. A global “last viewed dashboard” lookup would silently answer the wrong question.

Attach the document, dashboard and expected revision when the user explicitly chooses the saved view. Spring derives the actor from the session and checks the private report before calling the model. The model selects a supported intent from the user's words. Spring rereads the report through the same calculator used by the dashboard, verifies the revision and returns the aggregate with page provenance. A tab restores its selection after revalidation only when the server still lists that dashboard and revision.

Sending a table to the model would disclose private rows and give the arithmetic two implementations. Matching fixed phrases would make ordinary paraphrases brittle. Classifying a question costs one inference and can still misunderstand it. Restricting the result to a read-only aggregate bounds the consequence. Dashboard turns are ephemeral. Users can reopen a changed report and ask again.
