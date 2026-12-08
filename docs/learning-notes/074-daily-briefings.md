# From a morning briefing to recurring work

**Use case.** A person checking their inbox and project channel wants the same sources waiting for them tomorrow. They read the preview once, confirm a daily time and return to the stored result. An individual item in the preview can become an editable task for a saved agent. The selected account label travels with that item.

![Scheduled briefing with its next run and latest result, using synthetic data](../design/daily-briefing.png)

**Engineering decision.** Saving the schedule is one transaction. Imagine that the database commits at 08:01 and the browser loses the response. Trying the same request again must return the schedule that was created, including any later pause. Issuing a fresh ID could create two daily jobs. Reusing the old ID for a changed selection must fail. The browser preserves the ID across uncertain retries. Spring checks schedule identity before admitting fresh work, and binds each new routine to current grants and the reviewed reader digest.

**Reference adoption.** The supplied bot examples show a user turning completed work into a routine from the same interaction. OpenBot documents owner-scoped routines, and Hermes documents recurring agent work. Zincc applies the interaction to an account preview, with its existing daily scheduler, scoped database reads and read-only MCP worker. These were design references. This component uses original code. [OpenBot](https://github.com/CopilotKit/OpenBot) · [Hermes Agent](https://github.com/NousResearch/hermes-agent)

**Verification and limits.** The database test moves a synthetic schedule across its due time, processes it twice and verifies a single job and a completed private result. The browser test loses the first save response, retries, opens the result from home, pauses the routine and carries one source item into an agent draft. Daily runs require the server and configured worker. Results appear inside Zincc. The briefing reads synced subjects, titles and summaries. It does not infer urgency or include full message bodies.

**Local verification, December 8, 2026.** In the signed-in workbench, the existing sample schedule opened its latest receipt. A new preview from the sample inbox reached the daily schedule review. We stopped before saving a standing routine on the developer account. The separate integration test exercised saving and executing a schedule against PostgreSQL and the installed Docker worker.
