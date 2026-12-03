# Asking about the dashboard on screen

**What we built.** A saved dashboard can answer “What’s the total after filtering?” and “Which page is that from?” The [chat component](../../frontend/src/DashboardChat.tsx) shows the figure, applied filter, row counts, saved revision and source PDF. Each browser tab carries its own selection.

**The engineering decision.** One piece needs language understanding and another needs exact arithmetic. [DashboardQuestions](../../src/main/java/io/zincc/knowledge/DashboardQuestions.java) sends the question and a short list of intents to the selected model. [KnowledgeReports](../../src/main/java/io/zincc/knowledge/KnowledgeReports.java) uses the same saved filter and decimal calculation as the dashboard button. Even a model that follows misleading instructions in the question can only select a supported read intent.

**Why check twice?** Imagine one person asks about revision 2 while another saves revision 3. The first check authorizes revision 2 before inference. A second check after inference discards a changed result. Switching workspaces also cancels the browser request so a late reply cannot appear in the next workspace.

**Verification and limits.** Three paraphrases against the signed-in synthetic invoice produced the same 17.00 USD and page 1. The [Java tests](../../src/test/java/io/zincc/knowledge/DashboardQuestionsTest.java) inspect the outbound prompt for private markers and simulate a revision change. The [browser regression](../../frontend/tests/workbench.spec.ts) checks independent selections and delayed responses. A user-entered question can itself contain private text. The route picker discloses where the question goes. Forecasting, comparing dashboards and changing filters require different actions.
