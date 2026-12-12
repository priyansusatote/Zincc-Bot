# Web workbench

## Reading and drafting in Chat

1. Choose a route. **Streaming supported** means the configured model route can return partial text. **Whole replies** deliver the text at completion. The note under the editor reflects the route behind a selected preset. A provider or a tool may still return one response. Older servers that omit capability metadata show the original picker.
2. Send a message. **Sending request** appears before server confirmation. The activity disclosure lists reported steps. While the model answers, type a follow-up in the editor. It remains a draft until you send it yourself.
3. Scroll up or choose **Pause scrolling** during an incremental reply. Reading pauses auto-follow only. Generation continues. Choose **Latest reply** to catch up.
4. Use **Wrap** for wide code. Choose **Focus** on completed replies of at least 220 characters for a separate reader with larger text. Escape closes the reader. Shared answer controls also appear where agents return formatted answers.
5. **Edit question** puts an interrupted request back in an empty editor without submitting it. A delivery error instead offers the original request for inspection and retry with its original ID.

[Desktop streaming preview](../design/chat-stream.png) · [Phone preview](../design/chat-stream-phone.png) · [Reading view](../design/chat-focus.png) · [Learning note](../learning-notes/100-streaming-chat.md)

## Workspace controls and feedback

- Use the orbit button in the top bar to pause motion. Zincc remembers the preference in this browser when storage is available. System reduced motion overrides it. The color scheme follows your device.
- The speaker button enables short interface tones until you mute them or reload the page. These acknowledge clicks. Look at the receipt for the actual outcome of a tool call. Dictation and read-aloud are separate.
- Move the pointer over the **New conversation** banner to tilt the 3D surface. Browsers without WebGL 2 show local artwork. There are no external assets or sound downloads.
- Once Chat has two questions, use **N questions** above the composer to jump to an earlier message. The current draft stays in place. **Latest reply** returns to the end. The list covers loaded turns in this thread only.
- Agent faces match across saved agents, the roster and the inbox. Different agents can share a face. Check the name and version when delegating.
- A check mark in the app picker identifies the current choice. **Connected accounts** shows actual access. Selecting an app does not grant it permission.

[Synthetic home](../design/workspace-home.png) · [Phone](../design/home-phone.png) · [Agent conversation](../design/agent-inbox.png) · [App selection](../design/app-library.png) · [Implementation and tests](../learning-notes/099-workbench-feedback.md)

## Automatic routing

Use **Chat** with **Find apps automatically** on. Try a current city weather question, “Which tools are available here?”, “Search the web for battery recycling research” or “Find my pages in Notion”. Discovery sees the current message and can receive a weather hint from the preceding completed chat turn. After asking “What’s the weather currently at Pune?”, try “in Delhi” or “what about Mumbai?” in the same chat. Each city gets a new lookup. Reopening the thread preserves this context. An unrelated or interrupted turn ends it. The selected model can route to an app, a plan, an independent critique and planner, or a normal response. Turn discovery off for text-only chat. A prompt asking for access lists configured actions and ready sources. Account consent can expire and catalog size is dynamic.

Public searches send the topic to Context.dev or the configured research provider. City lookups send a place to Open-Meteo and use the first geocoding match. Check the country and timestamp. For app matches the current request may go to Composio and the model may draft inputs. Keep private data and credentials out of public queries. App writes need review. The native inbox Conversation mode can also route to live lookups, app tools or a same-route review team. A team receives the current goal. It does not inherit connector authority.

Returning to the same tab silently checks membership. Same-identity drafts and the visible thread survive. Reloading discards unsent drafts. Open a saved chat to recover committed text.

## Plan actions

1. In **Agent inbox** select **Plan actions**, type a goal and select **Open plan**. You can also open **Find a tool → Plan actions**. **Create plan** sends the goal to the selected route for decomposition. **Plan manually** lets you choose individual tasks.
2. Inspect up to four steps. Choose Composio for app actions, a Context.dev source for public search, or a registered MCP server for an exact action name. For independent actions you can approve the group together. Mark **Pause before this action** whenever an earlier outcome should affect the next step.
3. **Prepare actions** sends the active tasks to discovery and can use the model to draft arguments. Check each tool, edit its JSON and choose **Review calls**. For private apps, finish the necessary link under **Browse apps**. Switching tabs inside the library preserves the plan.
4. **Approve and run** submits only the reviewed group, in order. After the server acknowledges the queue, you can close the browser. Keep the Zincc backend, PostgreSQL and Temporal running. Previously completed actions remain completed on interruption. If an outcome is uncertain, inspect **Activity** and the external destination before trying again. There is no automatic replay or rollback.
5. At a pause, inspect the receipts and results. For a dependent Composio task, **Use an earlier result** inserts an editable excerpt for the drafting route. Remove private details before preparing the next action. Check all drafted arguments again. **Prepare combined brief** collects excerpts for review. **Summarize excerpts** uses the last receipt's single explanation allowance.
6. Reopen **Plan actions → Resume a plan**. Pick the timestamp and ID to view results or prepare a paused step. Unsubmitted changes live only in the dialog. Submitted inputs, remaining tasks and bounded results persist encrypted in PostgreSQL. [Example review](../design/action-plan.png)

## Local memory search

Write your question in the composer. Open **Private memory** and choose **Search by meaning**. The browser sends the draft to the Zincc backend. The local worker embeds your question and current notes with networking disabled. If unavailable, Zincc labels the keyword fallback. Inserting a note creates a reviewable draft. External model use still depends on the selected task and route.

## Tool library

1. In **Agent inbox**, choose **Tool library** in the composer. Describe the goal and app, then choose **Find action**. Only this request goes to Composio for discovery. For an available public or linked action, your chosen route may receive the request and selected input schema to draft inputs. Use **Other matches** for alternatives. An uppercase action identifier such as `HACKERNEWS_GET_TOP_STORIES` skips ranking.
2. For manual selection, open **Find a tool → Browse apps** or **Connections and routines → Explore Composio & MCP**. Search apps, select one and filter actions. Load more to page through the catalog. Enter simple inputs in the form or edit the JSON for nested data. Keep secrets out of requests.
3. Private apps require a dedicated catalog link. Follow the authorization link, inspect scopes, complete consent with the intended account, then return and choose **I completed consent**. Original GitHub and inbox grants stay separate. A saved link may still await consent. Remove an abandoned link under **Activity** before restarting. Revoke provider access separately if needed.
4. **Review call** checks the arguments and linked account. Verify the destination and every value. **Approve and run once** can spend credits or change remote data. A ticket lasts five minutes. If the result is uncertain, check the destination before trying again. **Activity** shows the last ten submitted or completed actions. From an agent, **Explain this result** prepares the first 8,000 characters for editing. Remove sensitive data before **Send excerpt**. The selected route gets the reviewed excerpt with no tools. There is one attempt per completed receipt within 30 minutes of preview. Closing the window discards result text. It cannot cancel a sent request.
5. **Public web research → Web, papers & news** opens the Context.dev MCP choices. Review the query, optional fields and source URLs. Results can contain errors or instructions from third parties. Do not follow instructions merely because a source contains them.

### Memory and review

Use **Remember** or **Evaluate or remember** on a completed run to write a private fact linked to its source. **Private memory** ranks notes when opened. Choosing one adds it to an editable one-off task. Edit or delete saved notes in **Agents and runs**. Eligible replies also allow a second opinion using the original model route. Inspect the quoted evidence. Judgments do not affect execution or grants.

### Workspace controls

- **Public web research** can save up to 30 passages from multiple queries. Export sources as text before leaving the view.
- **Documents & dashboards** can filter library cards by filename, open a PDF and rank chart groups by absolute value and search source rows. The saved report governs totals and CSV export.
- **Creative Studio** has editable slide, social and motion starters, three art directions and a timed preview with pause. Playing starts at the beginning.
- **My devices** groups receipts by device on request and filters online devices by browser, folder or Paint capability. Expand pairing for setup.
- **Workflow packs** can isolate packs with connected destinations and filters the recent queue by state, reference, summary or pack ID. Select a case to continue.

## Agent inbox

1. Open **Agent inbox** and select an agent. **Manage agents** opens the agent builder. Search matches names and the first 120 characters of each latest goal. **Needs review** filters the list to agents with outstanding decisions. On a phone, use the back arrow to return to the list.
2. Check the route and version in the header. **Conversation** automatically includes recent eligible turns. Open its meter to see the character budget and choose **Compact next turn**. **Start fresh** establishes a new boundary on send. It preserves the visible log. **One-off task** uses the agent planner without carrying conversation history. **List tasks** requests a read through its task connection. **Recall memory locally** searches saved memory and offers a link to current sources. Press Enter to submit or Shift+Enter for a new line.
3. The conversation shows your latest 20 runs for this agent. Conversation turns share a bounded history within your account, workspace and agent version. To include material from another run explicitly, choose **Quote reply** or **Pass to**. The quoted result appears in the recipient’s editor. Check its contents and mode, add your instructions and send. The complete goal must fit in 2,000 characters.
4. Drafts survive switching agents and opening other tools within the mounted workspace. Reloading the browser or switching workspaces clears drafts. Accepted runs remain on the server. If delivery is uncertain, **Retry** reuses the original request ID.
5. **Review pending action** opens the oldest decision for that agent, even if newer tasks have displaced it from the conversation. The existing review screen handles approval, cancellation and receipt checks.
6. Select **Auto team** to send only your current message to up to three of your own agents on the same route. The lead combines their independent reviews. You need at least one eligible reviewer and quota for the lead and each reviewer. Use **Agents and runs** to choose reviewers manually.
7. Expand **Activity** to inspect a recorded run. The newest active run streams updates. Older runs show a snapshot on demand. A completed team or task action shows applicable execution checks. Times are relative to the first event. Pre-V23 runs without recorded events have no trace.
8. Select **Connected apps** and ask for recent commits or an inbox summary. Shortcuts fill the editor. **Run with apps** performs discovery and may ask you to select an account. This direct request uses your connections and the agent’s model route for interpretation. Its result card is temporary. An issue draft still needs approval. App data never automatically enters conversation context.

The meter measures the serialized history portion only. The regular budget is 6,000 characters and compact is 1,800, with at most 24 previous turns. The most recent reply can be clipped if too long. History excludes tool-bearing runs, stand-alone tasks, saved notes and reviewer outputs. If an early detail matters after trimming, quote it in the next message.

## Conversations, tools and agents

- **Chat.** The user message sits above the reply, which identifies its model route. During generation the response shows its current state. After completion, **Copy reply** preserves Markdown. Open **Connected apps** for a dedicated account, briefing or GitHub view. Going back restores the chat draft.
- **Tool activity.** When chat finds a connected app, expand the activity row to inspect discovery and the requested operation. The connector result appears below. A GitHub creation preview still requires approval. A delivery marked unconfirmed needs a provider check. The activity row describes the current interaction and resets on a new request.
- **Agents and runs.** Choose an agent and **View this agent’s runs**, or use the agent and activity filters in **Run activity**. Select a job to inspect its goal, attributed outcome, most recent recorded tool step and available decisions. A recorded task-list read can expand to show the returned titles.
- **App library.** Search app names or supported actions. Select a matching tile to see its setup, scope and authorization controls. The directory distinguishes real accounts and sample accounts. GitHub shows its repository link status in its own setup panel.
- **Page sections.** On tool pages, open the menu in the header and choose a visible section. The keyboard focus and scroll position move together. Escape closes the menu.

## Start and follow work

Open **New conversation** to type a task or choose a shortcut for a briefing, agent, public research or PDF. **Needs your review** opens a pending decision. **Active runs** opens one of your three most recently created queued, running or approved runs. The visible home checks for changes every 30 seconds. **Saved agents** opens a definition, where the task form appears before version settings.

On a desktop, **Hide sidebar** makes room for a longer conversation. On a phone, use the navigation menu. **Copy reply** copies the complete Markdown of a finished answer, including lists and fenced code. Individual code blocks also have a copy control. [Desktop](../design/workspace-home.png) · [Phone](../design/home-phone.png)

## Morning agent

1. In a new chat with **Find apps automatically** on, choose **Set up a morning agent** to open the account picker directly. Your unsent chat text stays in place. Alternatively, select a chat model and send “Check Gmail, Slack and GitHub every morning and draft replies for review.”
2. Select one to four synced Gmail inboxes, Slack channels or calendars. Optionally select the connected GitHub repository. Samples are hidden by default. Refresh stale accounts in Connections and routines.
3. Choose a **Review model**, then **Preview morning agent**. The model receives up to three recent subjects, message summaries, event titles or open issue titles per source. Review up to five suggestions alongside the evidence. The view retains unranked items if the model fails. Use **Edit sources or model** to try a different route without changing the chat model.
4. Open **Review draft** to edit and copy a reply. **Back to review** from scheduling preserves edits. Refreshing, changing inputs or leaving setup discards them. Send replies yourself in the source app.
5. Choose **Schedule morning agent**. Check the name, time, zone, accounts and model. The Gmail-only reader requires explicit replacement to schedule Slack or Calendar. Confirming that upgrade pauses your older briefing routines, including event triggers. Recreate those routines with the new reader if needed. To keep them active, leave the upgrade unchecked and use Gmail alone.
6. Confirm only if the server may repeat this data transfer daily. Keep the server online. In **My daily briefings**, choose **Run now** or **Open latest result**. Run now follows its own request for up to 100 seconds. Closing the view stops polling and leaves the job on the server. Pause a schedule to stop future runs.

**Choosing a model.** The picker groups routing presets and configured routes. The line beneath it identifies the resolved route. Reopening a conversation restores its last saved route. If that route is missing, the composer keeps the draft and asks for a replacement. An unsent model change in a saved conversation lasts while that chat stays open. A saved turn carries the model route across reloads. New drafts keep their own selection during the current workspace session.

With connected apps enabled, ask **show my open issues**, then **only mine?**. Enter a GitHub username in the result or reply with **@username** in chat. The card names the repository and filter and links each issue to GitHub. A clear read uses the connected repository directly. Other phrasing uses the selected model. Assistant messages support Markdown headings, emphasis, lists, quotes, tables, web links and code blocks. **Copy code** copies just that block. [Learning note](../learning-notes/075-github-reads-and-replies.md)

Sign-in opens a fresh draft. **Recent conversations** reopens saved threads. **Saved agents** carries the draft to the selected agent, and **Needs your review** opens the corresponding run. Sending with no model selected focuses the model picker and keeps the draft. Enter sends a ready message and Shift+Enter adds a line. Choosing **Research a topic** copies the draft to a public search form. Review the terms and choose **Search sources** to submit it.

In **Workflow packs**, search by task or choose a recent case to reopen its details. **Connections and routines** shows your connected accounts first. Expand **Sample accounts** there, or enable **Show sample accounts** inside a manual source briefing to try sample data. Paired runners are under **My devices**. [Home screen preview](../design/workspace-home.png)

Press **Ctrl K** or **Command K** to find a tool or a conversation in the current workspace. **Ctrl Enter** or **Command Enter** sends a ready chat message. In Studio, **Jump to preview** moves keyboard focus to the artifact. In **Agents and runs**, the **Needs review** filter limits the activity list to runs with a pending decision. [P11 guide and screenshots](../phases/p11-workbench.md)

Select **Creative Studio** to generate or edit a document, slide, social graphic or scene. The [Studio guide](creative-studio.md) covers revision history, exports and workspace publication.

Use **New conversation** to start a thread, select its model in the composer, and find saved conversations in the sidebar. Switching between a tool and the current chat preserves its pending draft. Changing workspace or signing out closes that workspace's views.

**Agents and runs** shows the agent roster, outstanding decisions and run receipts. Select an agent to work with its definition, engine and runs. Research, documents, routines and customer devices have separate destinations, visible when enabled for the workspace. On a phone, open **Workspace menu** to reach those destinations. The account button is in the top bar. The palette follows the device appearance setting.

![Zincc conversation workspace with sample history](../design/workbench-desktop.png)

The screenshot uses synthetic workspace and conversation data. [Phone view](../design/workbench-phone.png) · [Learning note](../learning-notes/047-workbench-navigation.md)

## Run the packaged application

See the [signed-in capability audit](../research/2026-11-27-live-capability-audit.md) for the coverage of each destination.

### Read a connected account

In **Connections and routines**, the app picker names each supported action. Select Gmail, Google Calendar or Slack to open its native account setup, or GitHub to open the Composio issue connection. Sample accounts are explicitly selected per provider. [Connector coverage](../learning-notes/064-connector-picker.md)

## Chat to action

**Make a morning briefing.** Open **Brief my workspace**, select your accounts and build the preview. Choose **Make this daily**, review the name, accounts, reader permissions, time and zone, then confirm. Up to four accounts can run daily. **My daily briefings** shows the next scheduled time, latest receipt and pause/resume controls. The home shortcut shows the next active personal schedule. Sample schedules have their own switch. **Back to briefing** returns to the one-time reader. To act on one preview item, choose **Delegate follow-up**, select an agent and review the goal before starting.

In **Chat**, leave **Find apps automatically** on and ask “Catch me up on mail and Slack.” If discovery identifies both connected providers, select the accounts and choose **Build briefing**. For a direct read, open **New conversation → Brief my workspace** or **Connected apps → Source briefing**. The direct path needs a fresh sync and works without inference. Each group shows its source, sample status and last sync. To refresh a stale account, use **Connections and routines**, then reopen the briefing or choose **Refresh accounts**.

“What’s in my inbox?” offers a single-account read. A linked GitHub repository can return open issues, open pull requests and recent default-branch commits, or prepare an issue for explicit approval. Turn off **Find apps automatically** for ordinary chat.

![Two selected sample accounts and their separate briefing results](../design/source-briefing.png)

To delegate, type a task in the composer and choose **Delegate task**. Pick a saved agent, edit the goal and review the run mode. **Start run** creates the request. **Open this run** links to its activity, including any later approval. The original chat draft stays available when returning to its thread.

App results are transient. Leaving the chat clears the result card. For requests that need interpretation, the selected model receives capability descriptions and the request during discovery and can be called again to plan the actual read or draft. Account labels and returned issue titles or inbox subjects stay out of these prompts and conversation history. [Design decision](../architecture-decisions/0021-chat-tool-discovery.md)

**GitHub pilot.** Configure `COMPOSIO_API_KEY` and one `ZINCC_GITHUB_REPOSITORY=owner/name` on the server, apply Flyway migrations through V17 and start the agents/OIDC workbench. Under **Connections and routines → Choose an app → GitHub**, select **Connect GitHub**, open **Authorize your GitHub account**, and complete consent. The account link is private to the current workspace member. If the consent link expires or the page closes before authorization, disconnect and reconnect.

In **Chat → Connected apps → GitHub issues**, choose a planner model, describe what you need and select **Run request**. For example, ask “Anything still open here?” or “The login button freezes on mobile. Can you file that?” Free-form interpretation sends the request to the selected model. Spring reads the first page of up to 30 repository entries and omits pull requests, or saves a proposed title and body for review. An ambiguous request can prompt a clarification. The current connector supports listing open issues and filing a new one. Only **Approve issue creation** sends the displayed proposal to GitHub. A completed receipt links to the issue. For a submitted receipt without a link, check GitHub before drafting again. [How request interpretation works](../learning-notes/050-github-intent.md)

**Disconnect GitHub** deletes the Composio session and disables further use of this grant in Zincc. To remove upstream OAuth consent, use your GitHub account settings. [Learning note](../learning-notes/049-github-approval.md)

In **Chat → Connected apps**, select a Gmail inbox, primary Google Calendar or Slack channel. Choose a planner, type “List the latest items from this account” and select **Run app request**. Check the account label, sample indicator and last sync time above the results. A successful empty read means the synced account contains no entries to show.

Choose **Manage connections** to authorize a real account. A sample requires selecting **Use sample account**. If a feed needs a sync, use **Sync now** in its connection row, then return and refresh the account list. The model receives the request you type and the provider type. The returned subjects, event titles or channel summaries remain in this view until you change the selection, leave it or run another request. Full-text search, reply drafting and sending require additional tools.

Use Node 26.13.1, pnpm 12.21.0 and the [project JDK](../../README.md). From the repository root on Windows:

```powershell
Set-Location frontend
pnpm install --frozen-lockfile
pnpm build
Set-Location ..
.\mvnw.cmd -Pworkbench verify
& "$env:JAVA_HOME/bin/java.exe" -jar target/zincc-control-plane-0.1.0-SNAPSHOT.jar
```

Open `http://127.0.0.1:8080/workbench/`. The default Spring profile shows the shell and explains how to enable sign-in. For real workspace access, apply migrations through V5 and configure the [OIDC profile](browser-sessions.md). Set its public base URL to the browser origin. The bundled application lands on the workbench after login. A plain backend build can still run independently. Use a clean build when switching Maven packaging profiles.

For frontend development, start Spring on port 8080 and run `pnpm dev` inside `frontend`. Open the Vite origin under `/workbench/`. The dev server proxies API, login and callback paths to Spring. Set `ZINCC_WORKBENCH_ENABLED=true` for the unbundled service and register the **Vite origin** as the public callback for that development client.

## Contract and verification

The [OpenAPI contract](../../frontend/openapi.json) defines the session, workspace and conversation endpoints. After changing it, run `pnpm generate`. The build checks that the generated file is current, type-checks, lints, and bundles the client. The client also checks response shapes at runtime.

After building, run `pnpm exec playwright install chromium` then `pnpm test:e2e`. To use an installed Edge browser instead, set `ZINCC_BROWSER_CHANNEL=msedge`. The browser tests use HTTP fixtures to exercise loading, invalid responses, retries, empty states, revoked access, keyboard navigation and account switching. The Java suite verifies real database filtering and the local OIDC flow. Windows x64 with Edge is the qualified browser environment for this task.
