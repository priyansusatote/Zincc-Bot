import { expect, test, type Page } from "@playwright/test";
import type { Membership, Session } from "../src/client";

const session: Session = {
	accountLabel: "Alex",
	provisioned: true,
	csrfHeader: "X-CSRF-TOKEN",
	csrfToken: "test-value",
};
const first: Membership = {
	workspaceId: "00000000-0000-4000-8000-000000000001",
	workspaceName: "Design",
	role: "owner",
};
const second: Membership = {
	workspaceId: "00000000-0000-4000-8000-000000000002",
	workspaceName: "Operations",
	role: "member",
};

test("agent context, reviewer timeline and app reads stay separate", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = "**/api/workspaces/" + first.workspaceId;
	const agent = {
		id: "specialist",
		version: 1,
		name: "Research",
		route: "desk",
	};
	const meter = { turns: 4, characters: 3000, limit: 6000, trimmed: false };
	const run = {
		id: "review",
		traceAvailable: true,
		agentId: agent.id,
		version: 1,
		state: "completed",
		goal: "Compare two proposals",
		steps: 1,
		mode: "auto-team",
		outcome: "A shorter trial is the safer option.",
	};
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(root + "/agents/inbox**", (r) =>
		r.fulfill({
			json: {
				agents: [agent],
				selected: agent.id,
				runs: [run],
				context: {
					recent: meter,
					compact: { turns: 2, characters: 900, limit: 1800, trimmed: true },
				},
			},
		}),
	);
	await page.route(root + "/agents/runs/review/trace", (r) =>
		r.fulfill({
			contentType: "text/event-stream",
			body:
				"data: " +
				JSON.stringify(
					["queued", "review", "completed", "synthesis", "completed"].map(
						(event, i) => ({
							seq: i + 1,
							slot: i >= 3 ? 0 : 1,
							agent: i >= 3 ? "Research" : "Editor",
							event,
							at: "2026-12-12T00:00:0" + i + "Z",
							step: 1,
						}),
					),
				) +
				"\n\n",
		}),
	);
	await page.goto("/workbench/");
	await page.getByRole("button", { name: "Agent inbox", exact: true }).click();
	await page.locator(".run-trace summary").click();
	await expect(page.locator(".run-trace")).toContainText("Editor · Reviewing");
	await expect(page.locator(".execution-checks")).toContainText(
		"1 / 1 reviews completed before synthesis",
	);
	await page.screenshot({ path: info.outputPath("agent-timeline.png") });
	await page.locator(".thread-meter summary").click();
	await expect(page.locator(".thread-meter")).toContainText("3,000 / 6,000");
	await page.getByRole("button", { name: "Compact next turn" }).click();
	await expect(page.locator(".thread-meter summary")).toContainText(
		"2 turns · 50% · Trimmed",
	);
	const mode = page.getByLabel("Agent task mode");
	await page.route(root + "/agents/runs/review/evaluate", (r) =>
		r.fulfill({
			json: {
				verdict: "partial",
				evidence: "shorter trial",
				reason: "Missing length",
				improvement: "Specify duration",
			},
		}),
	);
	await page.getByText("Evaluate or remember").click();
	await page.getByRole("button", { name: "Evaluate answer" }).click();
	await expect(page.locator(".answer-review blockquote")).toHaveText(
		"shorter trial",
	);
	await page.getByText("Evaluate or remember").click();
	await page.route(root + "/agents/memory", (r) =>
		r.fulfill({
			json: [
				{ id: "plan", topic: "Report", fact: "Friday" },
				{ id: "test", topic: "Trial", fact: "Four weeks" },
			],
		}),
	);
	await page.getByLabel("Message agent").fill("Trial");
	await page.getByText("Private memory", { exact: true }).click();
	const firstNote = page
		.locator(".recall-drawer button")
		.filter({ hasText: "Four weeks" })
		.first();
	await expect(firstNote).toContainText("Four weeks");
	await page.route(root + "/agents/memory/search", (r) =>
		r.fulfill({
			json: {
				method: "hybrid",
				notes: [{ id: "test", topic: "Duration", fact: "Four weeks" }],
			},
		}),
	);
	await page.getByRole("button", { name: "Search by meaning" }).click();
	await expect(
		page.getByText("Local semantic + keyword matches"),
	).toBeVisible();
	await firstNote.click();
	await expect(mode).toHaveValue("model");
	await expect(page.getByLabel("Message agent")).toHaveValue(/Four weeks/);
	await page.getByLabel("Message agent").fill("");
	await mode.selectOption("auto-team");
	await expect(page.getByText(/Up to three of your agents/)).toBeVisible();
	await mode.selectOption("apps");
	await page.route(root + "/integrations/chat-discovery", (r) =>
		r.fulfill({
			json: {
				kind: "tools",
				targets: [
					{
						id: "connected",
						provider: "github",
						ready: true,
						label: "demo/app",
					},
				],
			},
		}),
	);
	await page.route(root + "/integrations/github/ask", (r) => {
		expect(r.request().postDataJSON()).toMatchObject({
			request: "Recent commits",
			target: "connected",
			route: "desk",
		});
		return r.fulfill({
			json: {
				kind: "commits",
				message: "",
				issues: [
					{
						url: "https://github.com/demo/app/commit/" + "1".repeat(40),
						title: "Improve onboarding",
					},
				],
			},
		});
	});
	await page.getByRole("button", { name: "Recent commits" }).click();
	await page.getByRole("button", { name: "Run with apps" }).click();
	await expect(
		page.getByRole("link", { name: "Improve onboarding" }),
	).toBeVisible();
	await page.screenshot({ path: info.outputPath("agent-activity.png") });
	await page.setViewportSize({ width: 375, height: 780 });
	await page
		.getByRole("navigation", { name: "Open agent conversation" })
		.getByRole("button")
		.click();
	await expect(
		page.getByRole("button", { name: "Run with apps" }),
	).toBeInViewport();
	expect(
		await page
			.locator(".agent-dialogue")
			.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
	).toBe(true);
});

for (const fail of [false, true])
	test(
		"reviewed multi-app plan " +
			(fail ? "stops on uncertain call" : "pauses before dependent task"),
		async ({ page }, info) => {
			await ready(page, [first]);
			const root = "**/api/workspaces/" + first.workspaceId;
			const agent = { id: "a", name: "Chief", route: "desk", version: 1 };
			await page.route(root + "/conversations", (r) =>
				r.fulfill({
					json: { threads: [], routes: ["desk"], agentsEnabled: true },
				}),
			);
			await page.route(root + "/agents/inbox**", (r) =>
				r.fulfill({ json: { agents: [agent], selected: "a", runs: [] } }),
			);
			const sent: string[] = [];
			const draft: string[] = [];
			const item = {
				app: "slack",
				slug: "SLACK_DRAFT",
				name: "Create draft",
				publicTool: false,
			};
			await page.route(root + "/integrations/tools", (r) => {
				const b = r.request().postDataJSON();
				if (b.operation === "queue") {
					const { calls, previous } = JSON.parse(b.arguments);
					expect(previous).toBe(sent.length ? "web-search" : undefined);
					for (const call of calls) {
						if (!call.ticket) break;
						sent.push(call.slug);
						if (fail) break;
					}
					const prior = previous
						? ["web-search", "scholar-search"].map((slug) => ({
								slug,
								ticket: slug,
								result: "test evidence",
							}))
						: [];
					return r.fulfill({
						json: {
							ticket: b.ticket,
							state: fail ? "stopped" : previous ? "completed" : "waiting",
							checkpoint: JSON.stringify([
								...prior,
								...calls.map((c: { ticket?: string }) =>
									c.ticket && !fail ? { ...c, result: "test evidence" } : c,
								),
							]),
						},
					});
				}
				if (b.operation === "draft") draft.push(b.arguments ?? "");
				if (b.operation === "search") expect(b.query).toBe("Slack draft");
				const responses: Record<string, unknown> = {
					status: { context: true, composio: true, links: ["slack"] },
					plan: {
						steps: [
							{ task: "solar panels", source: "web-search", dependent: false },
							{
								task: "solar panels",
								source: "scholar-search",
								dependent: false,
							},
							{ task: "Slack draft", source: "apps", dependent: true },
						],
					},
					search: { items: [item] },
					inspect: {
						tool:
							b.app === "context.dev"
								? { app: b.app, slug: b.slug, name: b.slug, publicTool: true }
								: item,
						schema: { properties: { query: { type: "string" } } },
					},
					draft: { arguments: '{"query":"summary"}' },
					preview: { ticket: b.slug, action: b.slug, arguments: b.arguments },
					execute: { receipt: b.ticket, result: "test evidence" },
				};
				return r.fulfill({ json: responses[b.operation] });
			});
			await page.goto("/workbench/");
			const click = (name: string) =>
				page.getByRole("button", { name, exact: true }).click();
			await click("Agent inbox");
			await page
				.getByLabel("Message agent")
				.fill("Research solar panels and draft an update");
			await page.getByLabel("Agent task mode").selectOption("plan");
			await click("Open plan");
			await click("Create plan");
			await click("Prepare actions");
			await click("Review calls");
			await expect(page.getByText("Approve and run 2 calls")).toBeVisible();
			expect(sent).toEqual([]);
			await click("Activity");
			await click("Plan actions");
			await page.screenshot({ path: info.outputPath("plan.png") });
			await click("Approve and run 2 calls");
			if (fail) {
				await expect(page.getByText("Plan stopped")).toBeVisible();
				expect(sent).toEqual(["web-search"]);
				await expect(
					page.getByRole("button", { name: /Approve and run/ }),
				).toHaveCount(0);
				return;
			}
			await expect(page.getByText("Use an earlier result")).toBeVisible();
			expect(sent).toEqual(["web-search", "scholar-search"]);
			expect(draft).toEqual([]);
			await page.getByText("Use an earlier result").click();
			await click("Insert web-search");
			await page.getByLabel(/Review excerpt for desk/).fill("edited excerpt");
			await click("Prepare actions");
			await click("Review calls");
			await click("Approve and run 1 call");
			await expect(page.getByText("Plan completed")).toBeVisible();
			expect(draft).toEqual(["edited excerpt"]);
			expect(sent).toEqual(["web-search", "scholar-search", "SLACK_DRAFT"]);
			await page.setViewportSize({ width: 390, height: 810 });
			const dialog = page.getByRole("dialog", { name: "Tool library" });
			expect(
				await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
			).toBe(true);
		},
	);

test("ranked tool discovery drafts only the top schema and waits for explicit approval", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = "**/api/workspaces/" + first.workspaceId;
	const agent = { id: "research", name: "Research", version: 1, route: "desk" };
	const item = {
		app: "notion",
		slug: "NOTION_FIND",
		name: "Find a page",
		description: "Search pages shared with this account.",
		publicTool: false,
	};
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(root + "/agents/inbox**", (r) =>
		r.fulfill({ json: { agents: [agent], selected: agent.id, runs: [] } }),
	);
	const calls: string[] = [];
	await page.route(root + "/integrations/tools", (r) => {
		const data = r.request().postDataJSON();
		calls.push(data.operation);
		expect(r.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
		const payload: Record<string, unknown> = {
			status: { composio: true, links: ["notion"] },
			search: { items: [item, { ...item, slug: "NOTION_OTHER" }] },
			inspect: {
				tool: item,
				schema: {
					properties: { query: { type: "string" } },
					required: ["query"],
				},
			},
			draft: { arguments: '{"query":"notes"}' },
			preview: { ticket: "once", action: item.slug, arguments: data.arguments },
			explain: { result: "One item found." },
			execute: { receipt: "once", result: '{"results":[{"title":"Agenda"}]}' },
		};
		if (data.operation === "explain")
			expect(data).toEqual({
				operation: "explain",
				route: "desk",
				ticket: "once",
				arguments: "redacted",
			});
		if (data.operation === "inspect") expect(data.slug).toBe(item.slug);
		if (data.operation === "execute") {
			expect(data.ticket).toBe("once");
			expect(JSON.parse(data.arguments)).toEqual({ query: "agenda" });
		}
		return r.fulfill({ json: payload[data.operation] });
	});
	await page.goto("/workbench/");
	await page.getByRole("button", { name: "Agent inbox", exact: true }).click();
	await page.getByLabel("Message agent").fill("Find my notes");
	await page.getByRole("button", { name: "Find a tool" }).click();
	const dialog = page.getByRole("dialog", { name: "Tool library" });
	await dialog.getByRole("button", { name: "Find best action" }).click();
	await expect(dialog.getByLabel("query *")).toHaveValue("notes");
	await dialog.getByLabel("query *").fill("agenda");
	await dialog.getByRole("button", { name: "Review call" }).click();
	await expect(dialog.getByText(/"agenda"/)).toBeVisible();
	expect(calls).toEqual(["status", "search", "inspect", "draft", "preview"]);
	await page.screenshot({ path: info.outputPath("tool-preview.png") });
	await page.setViewportSize({ width: 390, height: 800 });
	expect(
		await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
	).toBe(true);
	await dialog.getByRole("button", { name: "Approve and run once" }).click();
	await expect(dialog.getByText("Agenda", { exact: true })).toBeVisible();
	expect(calls).not.toContain("explain");
	await dialog.getByText("Explain this result").click();
	await dialog.getByLabel("Excerpt for desk").fill("redacted");
	await dialog.getByRole("button", { name: "Send excerpt" }).click();
	await expect(dialog.getByText("One item found.")).toBeVisible();
	expect(calls.filter((c) => c === "execute")).toHaveLength(1);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await page
		.getByRole("navigation", { name: "Open agent conversation" })
		.getByRole("button")
		.click();
	await page.getByLabel("Agent task mode").selectOption("catalog");
	await page.getByRole("button", { name: "Find action", exact: true }).click();
	await expect(dialog.getByLabel("query *")).toHaveValue("notes");
	expect(calls.slice(-4)).toEqual(["status", "search", "inspect", "draft"]);
	expect(calls.filter((c) => c === "execute")).toHaveLength(1);
});
async function ready(page: Page, workspaces: Membership[] = [first, second]) {
	await page.route("**/api/session", (route) =>
		route.fulfill({ json: session }),
	);
	await page.route("**/api/workspaces", (route) =>
		route.fulfill({ json: workspaces }),
	);
	for (const workspace of workspaces) {
		await page.route(
			`**/api/workspaces/${workspace.workspaceId}/integrations/briefing-schedules`,
			(r) =>
				r.fulfill({
					json: {
						skill: {
							name: "briefing",
							version: 2,
							digest: "test",
							permissions: ["gmail", "calendar", "slack"],
						},
						installed: false,
						schedules: [],
					},
				}),
		);
		await page.route(
			`**/api/workspaces/${workspace.workspaceId}/agents/home`,
			(r) => r.fulfill({ json: { agents: [], reviews: [] } }),
		);
		await page.route(
			`**/api/workspaces/${workspace.workspaceId}/conversations`,
			(route) => route.fulfill({ json: { threads: [], routes: [] } }),
		);
		await page.route(`**/api/workspaces/${workspace.workspaceId}`, (route) =>
			route.fulfill({ json: workspace }),
		);
	}
}

test("agent inbox keeps context explicit, isolates drafts and retries the same admission", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = "**/api/workspaces/" + first.workspaceId;
	const agents = [
		"Chief of staff",
		"Research desk",
		"Calendar",
		"Inbox manager",
		"Project lead",
	].map((name, index) => ({
		id: "a0000000-0000-4000-8000-00000000000" + index,
		name,
		route: "desk",
		version: 2,
		reviewId: index === 2 ? "pending" : null,
		state: index === 2 ? "waiting" : "completed",
		preview: [
			"What needs my attention?",
			"Compare the two proposals",
			"Move the planning session",
			"Collect the team’s replies",
			"Prepare the Friday update",
		][index],
		createdAt: "2026-12-11T10:00:00Z",
	}));
	const answer =
		"## Friday priorities\n\nThe design review is ready. Two items need you.\n\n- **Calendar** · Confirm the new meeting time.\n- **Research** · Choose a proposal.";
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	const commands: { goal: string; requestId: string }[] = [];
	await page.route(root + "/agents/inbox**", (r) => {
		const selected =
			new URL(r.request().url()).searchParams.get("agentId") || agents[0].id;
		const runs =
			selected === agents[0].id
				? [
						{
							id: "weekly",
							agentId: selected,
							version: 2,
							state: "completed",
							goal: agents[0].preview,
							steps: 2,
							outcome: answer,
							createdAt: agents[0].createdAt,
						},
					]
				: [];
		return r.fulfill({ json: { agents, selected, runs } });
	});
	await page.route(root + "/agents/" + agents[1].id + "/runs", (r) => {
		const body = r.request().postDataJSON();
		commands.push(body);
		return commands.length === 1
			? r.abort()
			: r.fulfill({ json: { id: body.requestId } });
	});
	await page.goto("/workbench/");
	await page.getByRole("button", { name: "Agent inbox", exact: true }).click();
	const directory = page.getByRole("navigation", {
		name: "Open agent conversation",
	});
	const editor = page.getByRole("textbox", { name: "Message agent" });
	await expect(
		page.getByRole("heading", { name: "Friday priorities" }),
	).toBeVisible();
	await page.screenshot({
		path: info.outputPath("agent-inbox.png"),
		animations: "disabled",
	});
	await editor.fill("My private draft");
	await page.getByRole("button", { name: "Chat", exact: true }).click();
	await page.getByRole("button", { name: "Agent inbox", exact: true }).click();
	await expect(editor).toHaveValue("My private draft");
	await page.getByRole("button", { name: "Quote reply" }).click();
	await expect(editor).toHaveValue(/My private draft\n\n> ## Friday/);
	await page
		.getByLabel("Prepare handoff to another agent")
		.selectOption(agents[1].id);
	await expect(editor).toHaveValue(/^> ## Friday/);
	await expect(editor).not.toHaveValue(/My private draft/);
	expect(commands).toHaveLength(0);
	await editor.fill("Summarize the options");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByRole("button", { name: "Retry", exact: true }).click();
	await expect(editor).toHaveValue("");
	expect(commands).toHaveLength(2);
	expect(commands[0]).toEqual(commands[1]);
	expect(commands[1]).toMatchObject({
		goal: "Summarize the options",
		mode: "thread",
		expectedVersion: 2,
	});
	await page.getByRole("button", { name: /Needs review ·/ }).click();
	await expect(directory.getByRole("button")).toHaveCount(1);
	await page.getByRole("button", { name: "All agents" }).click();
	await page.getByRole("searchbox").fill("attention");
	await expect(directory.getByRole("button")).toHaveCount(1);
	await directory.getByRole("button").click();
	await expect(editor).toHaveValue(/My private draft/);
	await page.setViewportSize({ width: 375, height: 760 });
	await page.emulateMedia({ colorScheme: "dark" });
	await editor.clear();
	await expect(
		page.getByRole("heading", { name: "Friday priorities" }),
	).toBeVisible();
	expect(
		await page
			.locator(".agent-dialogue")
			.evaluate((el) => el.scrollWidth - el.clientWidth),
	).toBeLessThanOrEqual(1);
	await page.screenshot({
		path: info.outputPath("agent-inbox-phone.png"),
		animations: "disabled",
	});
	await page.getByRole("button", { name: "Back to agents" }).click();
	await expect(directory).toBeVisible();
});

test("workspace starts with current work and opens the exact agent or review", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	const agent = {
		id: "10000000-0000-4000-8000-000000000001",
		name: "Inbox assistant",
		version: 3,
		route: "desk",
		mine: true,
	};
	const run = {
		id: "20000000-0000-4000-8000-000000000001",
		agentId: agent.id,
		version: 3,
		goal: "Review the event invitation",
		mode: "create",
		state: "waiting",
		steps: 1,
		title: "Event invitation",
		digest: "synthetic",
	};
	const activeRun = {
		...run,
		id: "20000000-0000-4000-8000-000000000002",
		goal: "Prepare weekly digest",
		state: "running",
		lastStep: "list",
		observation: '["Collect updates","Review draft"]',
	};
	await page.route(root + "/conversations", (r) =>
		r.fulfill({
			json: {
				threads: [{ id: "past", title: "Previous conversation" }],
				routes: ["desk"],
				agentsEnabled: true,
				knowledgeEnabled: true,
				publicResearch: true,
				researchSource: "English Wikipedia",
			},
		}),
	);
	await page.route(root + "/agents/home", (r) =>
		r.fulfill({
			json: {
				agents: [agent],
				reviews: [{ id: run.id, label: run.title, state: "waiting" }],
				activeRuns: [
					{ id: activeRun.id, label: activeRun.goal, state: activeRun.state },
				],
			},
		}),
	);
	await page.route(root + "/agents", (r) =>
		r.fulfill({
			json: {
				agents: [agent],
				runs: [run, activeRun],
				routes: ["desk"],
				connection: { active: true },
				provider: "sandbox-tasks",
			},
		}),
	);
	let sent = 0;
	await page.route(root + "/integrations/chat-discovery", (r) => {
		sent++;
		return r.fulfill({ json: { kind: "chat", targets: [] } });
	});
	await page.goto("/workbench/");
	const saved = page.getByRole("region", { name: "Saved agents" });
	await expect(
		saved.getByRole("button", { name: /Inbox assistant/ }),
	).toBeVisible();
	await expect(page.locator(".history button[aria-current=true]")).toHaveCount(
		0,
	);
	await page.getByRole("button", { name: "Hide sidebar" }).click();
	await expect(
		page.getByRole("navigation", { name: "Workspace tools" }),
	).toBeHidden();
	await page.getByRole("button", { name: "Show sidebar" }).click();
	const pickerBox = await page.getByLabel("Model route").boundingBox();
	const sendBox = await page
		.getByRole("button", { name: "Send message", exact: true })
		.boundingBox();
	expect(Math.abs((pickerBox?.y ?? -100) - (sendBox?.y ?? -200))).toBeLessThan(
		18,
	);
	await page.screenshot({
		path: info.outputPath("workspace-home.png"),
		animations: "disabled",
	});
	await page.setViewportSize({ width: 375, height: 760 });
	await page.emulateMedia({ colorScheme: "dark" });
	await page.screenshot({
		path: info.outputPath("home-phone.png"),
		animations: "disabled",
	});
	await page.setViewportSize({ width: 1280, height: 800 });
	await page
		.getByRole("region", { name: "Active runs" })
		.getByRole("button", { name: /Prepare weekly digest/ })
		.click();
	await expect(page.locator('[id="run-' + activeRun.id + '"]')).toBeFocused();
	const activityReader = page.getByRole("region", {
		name: "Run activity",
		exact: true,
	});
	await activityReader.getByText("Read task list", { exact: true }).click();
	await expect(activityReader.getByRole("listitem")).toHaveText([
		"Collect updates",
		"Review draft",
	]);
	await activityReader
		.getByRole("navigation", { name: "Choose a run" })
		.getByRole("button", { name: /Review the event invitation/ })
		.click();
	await expect(
		activityReader.getByRole("button", { name: "Approve exact task" }),
	).toBeVisible();
	await activityReader.scrollIntoViewIfNeeded();
	await page.screenshot({
		path: info.outputPath("run-reader.png"),
		animations: "disabled",
	});
	await page
		.getByRole("navigation", { name: "Workspace tools" })
		.getByRole("button", { name: "Chat", exact: true })
		.click();
	const draft = page.getByRole("textbox", { name: "Message", exact: true });
	await draft.fill("Prepare a launch outline");
	await draft.press("Shift+Enter");
	await draft.press("b");
	await draft.press("Enter");
	await expect(page.getByLabel("Model route")).toBeFocused();
	await expect(draft).toHaveValue("Prepare a launch outline\nb");
	expect(sent).toBe(0);
	await saved.getByRole("button", { name: /Inbox assistant/ }).click();
	await expect(
		page.getByRole("textbox", { name: "Goal", exact: true }),
	).toHaveValue("Prepare a launch outline\nb");
	await page
		.getByRole("navigation", { name: "Workspace tools" })
		.getByRole("button", { name: "Chat", exact: true })
		.click();
	await page
		.getByRole("region", { name: "Needs your review" })
		.getByRole("button", { name: /Event invitation/ })
		.click();
	await expect(page.locator('[id="run-' + run.id + '"]')).toBeFocused();
});

test("a morning agent previews only approved sources and schedules the reviewed model", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	const route = "openrouter-free";
	const targets = ["gmail", "slack", "github"].map((provider, i) => ({
		id: String(i),
		provider,
		label: ["Work inbox", "Project updates", "demo/repo"][i],
		ready: true,
		sample: false,
	}));
	const review = {
		route,
		notices: [],
		items: [
			{
				item: {
					provider: "slack",
					source: "Project updates",
					sample: false,
					url: "",
					summary: "Please review the launch plan by noon.",
				},
				urgent: true,
				reason: "Review requested before noon.",
				draft: "Can you share the latest version?",
			},
		],
	};
	await page.route(root + "/conversations", (r) =>
		r.fulfill({
			json: { threads: [], routes: [route, "desk"], agentsEnabled: true },
		}),
	);
	await page.route(root + "/integrations/chat-discovery", (r) =>
		r.fulfill({ json: { kind: "morning", targets } }),
	);
	let reads = 0;
	let schedule = "";
	await page.route(root + "/integrations/morning-review", (r) => {
		reads++;
		expect(r.request().postDataJSON()).toEqual({
			route,
			feeds: ["0", "1"],
			githubTarget: "2",
		});
		return r.fulfill({ json: review });
	});
	await page.route(root + "/integrations/briefing-schedules", (r) => {
		if (r.request().method() === "POST") {
			const body = r.request().postDataJSON();
			expect(body).toMatchObject({
				reviewRoute: route,
				replaceDigest: "gmail-only",
				digest: "checked",
				feeds: ["0", "1"],
				githubTarget: "2",
				name: "Morning agent",
			});
			schedule = body.id;
			return r.fulfill({ json: { id: schedule } });
		}
		return r.fulfill({
			json: {
				installed: true,
				skill: { version: 1, digest: "gmail-only", permissions: ["gmail"] },
				upgrade: {
					version: 2,
					digest: "checked",
					permissions: ["gmail", "slack"],
				},
				schedules: schedule
					? [
							{
								id: schedule,
								name: "Morning agent",
								reviewRoute: route,
								paused: false,
								time: "08:00",
								zone: "UTC",
								sample: false,
							},
						]
					: [],
			},
		});
	});
	let cause = "daily/previous";
	let checks = 0;
	await page.route(root + "/integrations/routines/*", (r) => {
		const body = r.request().postDataJSON();
		expect(body.action).toBe("run");
		cause = "manual/" + body.attempt;
		return r.fulfill({ status: 204 });
	});
	await page.route(root + "/integrations/briefing-schedules/*/latest", (r) =>
		r.fulfill({
			json: [
				{
					cause,
					state:
						cause.startsWith("manual/") && checks++ === 0
							? "queued"
							: "complete",
					receipt: "Ready",
					created_at: "2026-12-09T08:00:00Z",
					review,
				},
			],
		}),
	);
	await page.goto("/workbench/");
	const draft = page.getByRole("textbox", { name: "Message", exact: true });
	await draft.fill("Keep this message");
	await page.getByRole("button", { name: "Set up a morning agent" }).click();
	const panel = page.getByRole("region", { name: "Morning agent" });
	await expect(draft).toBeHidden();
	await expect(
		panel.getByRole("button", { name: "Preview morning agent" }),
	).toBeDisabled();
	for (const target of targets)
		await panel
			.getByRole("checkbox", { name: new RegExp(target.label) })
			.check();
	expect(reads).toBe(0);
	await expect(
		panel.getByRole("button", { name: "Preview morning agent" }),
	).toBeDisabled();
	await panel.getByLabel("Review model").selectOption(route);
	await panel.getByRole("button", { name: "Preview morning agent" }).click();
	await expect(panel.getByLabel("Review model")).toBeHidden();
	await panel.getByText("Review draft").click();
	await panel.getByLabel("Suggested reply").fill("Thanks, I'll read the plan.");
	expect(schedule).toBe("");
	await panel.getByRole("button", { name: "Schedule morning agent" }).click();
	await page.getByRole("button", { name: "Back to review" }).click();
	await expect(panel.getByLabel("Suggested reply")).toHaveValue(
		"Thanks, I'll read the plan.",
	);
	await page.setViewportSize({ width: 375, height: 760 });
	await expect(page.locator(".morning-thread")).toBeVisible();
	expect(
		await page
			.locator(".morning-thread")
			.evaluate((el) => el.scrollWidth - el.clientWidth),
	).toBeLessThanOrEqual(1);
	await page.screenshot({ path: info.outputPath("review-phone.png") });
	await page.setViewportSize({ width: 1280, height: 800 });
	await panel.getByRole("button", { name: "Schedule morning agent" }).click();
	await expect(
		page.getByRole("button", { name: "Confirm daily schedule" }),
	).toBeDisabled();
	await page.getByRole("checkbox", { name: /Enable the Gmail, Slack/ }).check();
	await page.getByRole("button", { name: "Confirm daily schedule" }).click();
	await page.getByRole("button", { name: "Open latest result" }).click();
	await expect(
		page.getByRole("region", { name: "Latest briefing" }),
	).toContainText("Review requested before noon.");
	await page.screenshot({ path: info.outputPath("morning-agent.png") });
	await page.getByRole("button", { name: "Run now", exact: true }).click();
	const latest = page.getByRole("region", { name: "Latest briefing" });
	await expect(latest).toContainText("Queued");
	await expect(latest).toContainText("Completed");
	expect(checks).toBe(2);
	expect(reads).toBe(1);
	await page.getByRole("button", { name: "Back to review" }).click();
	await panel.getByRole("button", { name: "Edit sources or model" }).click();
	await panel.getByLabel("Review model").selectOption("desk");
	await expect(
		panel.getByRole("button", { name: "Schedule morning agent" }),
	).toHaveCount(0);
	await expect(
		panel.getByRole("checkbox", { name: /Work inbox/ }),
	).toBeChecked();
	await page.getByRole("button", { name: "Back to chat", exact: true }).click();
	await expect(draft).toHaveValue("Keep this message");
	await page.getByLabel("Model route").selectOption(route);
	await draft.fill("Review my inbox daily");
	await page.getByRole("button", { name: "Send message" }).click();
	await expect(panel.getByLabel("Review model")).toHaveValue(route);
	expect(reads).toBe(1);
});

test("ordinary chat finds issues and asks which inbox before reading", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	const inboxes = ["Home", "Work"].map((label, i) => ({
		provider: "gmail",
		id: String(i),
		label,
		sample: false,
		ready: true,
	}));
	const github = {
		provider: "github",
		id: "connected-repo",
		label: "demo/test",
		sample: false,
		ready: true,
	};
	await page.route(root + "/integrations/chat-discovery", (r) => {
		expect(r.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
		const { question, route } = r.request().postDataJSON();
		expect(route).toBe("desk");
		return r.fulfill({
			json: {
				kind: "tools",
				targets: question.includes("inbox") ? inboxes : [github],
			},
		});
	});
	let reads = 0;
	let releaseGithub!: () => void;
	const waitForGithub = new Promise<void>((resolve) => {
		releaseGithub = resolve;
	});
	await page.route(root + "/integrations/github/ask", async (r) => {
		await waitForGithub;
		const request = r.request().postDataJSON().request;
		if (request === "only mine?")
			return r.fulfill({
				json: {
					needsAssignee: true,
					message: "Which GitHub username should I look up?",
					issues: [],
					proposal: null,
				},
			});
		if (request === "open issues assigned to @alex")
			return r.fulfill({
				json: { assignee: "alex", message: "", issues: [], proposal: null },
			});
		expect(r.request().postDataJSON()).toMatchObject({
			target: github.id,
			request: "show my open issuess",
			route: "desk",
		});
		return r.fulfill({
			json: {
				message: "",
				proposal: null,
				issues: [
					{
						title: "Login broken",
						url: "https://github.com/demo/test/issues/2",
					},
				],
			},
		});
	});
	await page.route(root + "/integrations/chat-read", (r) => {
		expect(r.request().postDataJSON().feed).toBe(inboxes[1].id);
		reads++;
		return r.fulfill({
			json: {
				action: "read_recent",
				provider: "gmail",
				label: "Work",
				fixture: false,
				syncedAt: "2026-11-30T12:00:00Z",
				items: [{ stamp: "1", summary: "Synthetic meeting" }],
			},
		});
	});
	await page.goto("/workbench/");
	await page.getByLabel("Model route").selectOption("desk");
	const input = page.getByRole("textbox", { name: "Message", exact: true });
	const send = page.getByRole("button", { name: "Send message" });
	await input.fill("show my open issuess");
	await send.click();
	const trace = page.locator(".call-trace");
	await expect(trace.getByRole("status")).toHaveText("Checking GitHub…");
	await trace.locator("summary").click();
	await expect(trace.getByRole("listitem")).toHaveText([
		"Find available apps",
		"GitHub · demo/test",
	]);
	releaseGithub();
	await expect(page.getByRole("link", { name: "Login broken" })).toBeVisible();
	await expect(input).toHaveValue("");
	await expect(trace.getByRole("status")).toHaveText("Response received");
	await page.screenshot({ path: info.outputPath("tool-call.png") });
	await input.fill("only mine?");
	await send.click();
	await page.getByLabel("Which GitHub username should I look up?").fill("alex");
	await page.getByRole("button", { name: "Find assigned issues" }).click();
	await expect(
		page.getByRole("heading", { name: "Open issues assigned to @alex" }),
	).toBeVisible();
	await expect(
		page.getByText("No open issues for @alex on this page."),
	).toBeVisible();
	await input.fill("my latest inbox subjects?");
	await send.click();
	await expect(
		page.getByText("Choose the account for this request"),
	).toBeVisible();
	expect(reads).toBe(0);
	await page.getByRole("button", { name: "Gmail · Work" }).click();
	await expect(page.getByRole("region", { name: "App result" })).toContainText(
		"Synthetic meeting",
	);
	expect(reads).toBe(1);
	await page
		.getByRole("button", { name: "New conversation", exact: true })
		.click();
	await expect(page.getByText("Synthetic meeting")).toHaveCount(0);
});

test("chat discovers two sources and reads only the selected accounts", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	const targets = ["gmail", "slack"].map((provider, i) => ({
		id: String(i),
		provider,
		label: i ? "Product channel" : "Team inbox",
		ready: true,
		sample: true,
	}));
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(root + "/integrations/chat-discovery", (r) =>
		r.fulfill({ json: { kind: "tools", targets } }),
	);
	let reads = 0;
	await page.route(root + "/integrations/chat-briefing", (r) => {
		reads++;
		expect(r.request().postDataJSON()).toEqual({ feeds: ["1", "0"] });
		expect(r.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
		return r.fulfill({
			json: [...targets].reverse().map((t) => ({
				feed: t.id,
				read: {
					...t,
					fixture: true,
					action: "read_recent",
					syncedAt: "2026-12-05T10:00:00Z",
					items: [{ stamp: "1", summary: "Item from " + t.label }],
				},
			})),
		});
	});
	await page.goto("/workbench/");
	await page.getByLabel("Model route").selectOption("desk");
	await page
		.getByRole("textbox", { name: "Message", exact: true })
		.fill("Catch me up on email and Slack");
	await page.getByRole("button", { name: "Send message" }).click();
	const build = page.getByRole("button", { name: "Build briefing" });
	await expect(build).toBeDisabled();
	await page.getByRole("checkbox", { name: /Product channel/ }).check();
	await page.getByRole("checkbox", { name: /Team inbox/ }).check();
	expect(reads).toBe(0);
	await build.click();
	await expect(page.getByText("2 items across 2 accounts")).toBeVisible();
	await expect(page.getByText("Item from Product channel")).toBeVisible();
	const panel = page.getByRole("region", {
		name: "Source briefing",
		exact: true,
	});
	await panel.screenshot({
		path: info.outputPath("briefing-desktop.png"),
		animations: "disabled",
	});
	await page.setViewportSize({ width: 390, height: 844 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	await expect(
		panel.getByRole("heading", { name: "Team inbox", exact: true }),
	).toBeVisible();
	await page.getByRole("checkbox", { name: /Team inbox/ }).uncheck();
	await expect(page.getByText("Item from Product channel")).toHaveCount(0);
	expect(reads).toBe(1);
});

test("a user previews the sources, schedules the same accounts, and returns to a real result", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	const feed = {
		id: "10000000-0000-4000-8000-000000000201",
		provider: "gmail",
		label: "Design inbox",
		fixture: false,
		ready: true,
	};
	let id = "",
		paused = false,
		posts = 0;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(root + "/integrations/chat-sources", (r) =>
		r.fulfill({ json: { sources: [feed], routes: [] } }),
	);
	await page.route(root + "/integrations/chat-briefing", (r) =>
		r.fulfill({
			json: [
				{
					feed: feed.id,
					read: {
						...feed,
						syncedAt: "2026-12-07T10:00:00Z",
						action: "read_recent",
						items: [{ stamp: "1", summary: "Design review moved to Tuesday" }],
					},
				},
			],
		}),
	);
	await page.route(root + "/integrations/briefing-schedules", (r) => {
		if (r.request().method() === "POST") {
			const d = r.request().postDataJSON();
			expect(d).toMatchObject({
				feeds: [feed.id],
				time: "09:15",
				name: "Design morning",
				zone: "Asia/Kolkata",
				digest: "test",
				version: 2,
			});
			if (posts === 0) {
				id = d.id;
				posts++;
				return r.abort("failed");
			}
			expect(d.id).toBe(id);
			posts++;
			return r.fulfill({ json: { id } });
		}
		return r.fulfill({
			json: {
				skill: {
					name: "briefing",
					version: 2,
					digest: "test",
					permissions: ["gmail", "calendar", "slack"],
				},
				installed: !!id,
				schedules: id
					? [
							{
								id,
								name: "Design morning",
								zone: "Asia/Kolkata",
								time: "09:15",
								nextTime: "2026-12-08T03:45:00Z",
								paused,
								sample: false,
							},
						]
					: [],
			},
		});
	});
	await page.route(root + "/integrations/briefing-schedules/*/latest", (r) =>
		r.fulfill({
			json: [
				{
					id: "job",
					name: "Design morning",
					state: "complete",
					created_at: "2026-12-08T03:45:00Z",
					receipt: "Design inbox · Tuesday design review",
				},
			],
		}),
	);
	await page.route(root + "/integrations/routines/*", (r) => {
		expect(r.request().postDataJSON().action).toBe("pause");
		paused = true;
		return r.fulfill({ status: 200 });
	});
	await page.goto("/workbench/");
	await page.getByRole("button", { name: /Brief my workspace/ }).click();
	await page.getByRole("checkbox", { name: /Design inbox/ }).check();
	await page.getByRole("button", { name: "Build briefing" }).click();
	await page.getByRole("button", { name: "Make this daily" }).click();
	await page.getByLabel("Briefing name").fill("Design morning");
	await page.getByLabel("Daily at").fill("09:15");
	await page.getByLabel("Time zone").fill("Asia/Kolkata");
	expect(posts).toBe(0);
	await page.getByRole("button", { name: "Confirm daily schedule" }).click();
	await page.getByRole("button", { name: "Retry same schedule" }).click();
	await expect(page.getByText("Daily briefing scheduled.")).toBeVisible();
	await page.getByRole("button", { name: "Back to chat" }).click();
	await page.getByRole("button", { name: /Design morning/ }).click();
	await page.getByRole("button", { name: "Open latest result" }).click();
	await expect(
		page.getByRole("region", { name: "Latest briefing" }),
	).toContainText("Tuesday design review");
	await page
		.getByRole("region", { name: "Daily briefings", exact: true })
		.screenshot({
			path: info.outputPath("daily-briefing.png"),
			animations: "disabled",
		});
	await page.getByRole("button", { name: "Pause schedule" }).click();
	await expect(
		page.getByRole("button", { name: "Resume schedule" }),
	).toBeVisible();
	expect(posts).toBe(2);
	await page.route(root + "/agents", (r) =>
		r.fulfill({
			json: {
				agents: [],
				runs: [],
				routes: [],
				connection: { active: false },
				provider: "sandbox-tasks",
			},
		}),
	);
	await page
		.getByRole("button", { name: "Back to briefing", exact: true })
		.click();
	await page.getByRole("checkbox", { name: /Design inbox/ }).check();
	await page.getByRole("button", { name: "Build briefing" }).click();
	await page
		.getByRole("button", {
			name: "Delegate follow-up: Design review moved to Tuesday",
			exact: true,
		})
		.click();
	await expect(
		page.getByRole("region", { name: "Task from chat" }),
	).toContainText("Follow up on this item from Design inbox.");
	await expect(
		page.getByRole("region", { name: "Task from chat" }),
	).toContainText("Design review moved to Tuesday");
});

test("manual briefing opens without a model and explains an empty directory", async ({
	page,
}) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(root + "/integrations/chat-sources", (r) =>
		r.fulfill({ json: { routes: [], sources: [] } }),
	);
	await page.goto("/workbench/");
	await page.getByRole("button", { name: /Brief my workspace/ }).click();
	await expect(
		page.getByText(
			"Connect Gmail, Google Calendar or Slack to build a briefing.",
		),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Build briefing" }),
	).toBeDisabled();
});

test("chat hands an editable draft to a versioned agent and links its run", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const agent = {
		id: "10000000-0000-4000-8000-000000000001",
		name: "Inbox assistant",
		version: 3,
		mine: true,
		route: "private",
	};
	const original = "Prepare tomorrow’s briefing\nInclude the design review.";
	const edited = original + " Include calendar.";
	let runId = "";
	await page.route(base + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(base + "/agents", (r) =>
		r.fulfill({
			json: {
				agents: [agent],
				routes: ["private"],
				available: true,
				provider: "sandbox-tasks",
				connection: { active: true },
				runs: runId
					? [
							{
								id: runId,
								agentId: agent.id,
								version: 3,
								goal: edited,
								mode: "recall",
								state: "completed",
								steps: 1,
							},
						]
					: [],
			},
		}),
	);
	await page.route(base + "/agents/" + agent.id + "/runs", (r) => {
		const body = r.request().postDataJSON();
		expect(body).toMatchObject({
			goal: edited,
			expectedVersion: 3,
			mode: "recall",
		});
		runId = body.requestId;
		return r.fulfill({ json: { id: runId } });
	});
	await page.goto("/workbench/");
	await page
		.getByRole("textbox", { name: "Message", exact: true })
		.fill(original);
	await page.getByRole("button", { name: "Delegate task" }).click();
	await expect(
		page.getByRole("region", { name: "Task from chat" }),
	).toContainText("Include the design review.");
	await page.getByRole("button", { name: /Inbox assistant .*v3/ }).click();
	const goalField = page.getByRole("textbox", { name: "Goal", exact: true });
	await expect(goalField).toHaveValue(original);
	await goalField.fill(edited);
	await page.getByLabel("Run mode").selectOption("recall");
	expect(runId).toBe("");
	await page.getByRole("button", { name: "Start run" }).click();
	const receipt = page.getByRole("link", { name: "Open this run" });
	await expect(receipt).toBeVisible();
	await expect(receipt).toHaveAttribute("href", "#run-" + runId);
	await receipt.click();
	await expect(page.locator('[id="run-' + runId + '"]')).toContainText(
		"Completed",
	);
});

test("keyboard search opens Studio on demand and protects the edited draft", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({
			json: { threads: [], routes: ["desk"], knowledgeEnabled: true },
		}),
	);
	await page.route(root + "/studio", (r) => r.fulfill({ json: [] }));
	await page.route(root + "/studio/images", (r) =>
		r.fulfill({ json: { enabled: false, model: "" } }),
	);
	const loaded: string[] = [];
	page.on("response", (r) => loaded.push(r.url()));
	await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
	await page.goto("/workbench/");
	const find = page.getByRole("button", { name: /Find in workspace/ });
	await find.focus();
	expect(loaded.some((url) => /assets\/CreativeStudio-/.test(url))).toBe(false);
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Find in workspace" });
	const search = dialog.getByRole("textbox");
	await expect(search).toBeFocused();
	await search.fill("nonexistent");
	await expect(dialog.getByRole("status")).toHaveText(
		"No matching tools or conversations.",
	);
	await page.keyboard.press("Escape");
	await expect(find).toBeFocused();
	await page.keyboard.press("Control+k");
	await search.fill("studio");
	await page.keyboard.press("ArrowDown");
	await expect(
		dialog.getByRole("button", { name: /Creative Studio/ }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	const studio = page.locator("section.creative-studio");
	await studio.getByRole("button", { name: "Open sample design" }).click();
	await studio.getByLabel("Title", { exact: true }).fill("Design review");
	await expect(
		studio.getByRole("img", { name: /preview of Design review/ }),
	).toBeVisible();
	await expect(studio.getByText("Unsaved edits")).toBeVisible();
	expect(loaded.some((url) => /assets\/CreativeStudio-/.test(url))).toBe(true);
	await page.screenshot({
		path: info.outputPath("studio-desktop.png"),
		animations: "disabled",
	});
	await page.setViewportSize({ width: 360, height: 780 });
	await studio.getByRole("link", { name: "Jump to preview" }).focus();
	await page.keyboard.press("Enter");
	await expect(page.locator("#studio-preview")).toBeFocused();
	const ax = await studio.ariaSnapshot();
	expect(ax).toContain('heading "Preview"');
	expect(ax).toContain('button "Save revision"');
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	await page.screenshot({ path: info.outputPath("studio-phone.png") });
	page.once("dialog", (d) => d.dismiss());
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await expect(studio.getByLabel("Title", { exact: true })).toHaveValue(
		"Design review",
	);
	page.once("dialog", (d) => d.accept());
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "Your account" }),
	).toBeVisible();
});

test("review status and primary actions meet the text contrast budget in both themes", async ({
	page,
}) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(root + "/agents", (r) =>
		r.fulfill({
			json: {
				agents: [],
				routes: [],
				provider: "sandbox-tasks",
				connection: { active: true },
				runs: [
					{
						id: "1234",
						goal: "Check the design",
						state: "waiting",
						version: 1,
						steps: 2,
						title: "Review design",
						digest: "fixture",
						resource: "personal",
					},
				],
			},
		}),
	);
	await page.goto("/workbench/");
	await page
		.getByRole("button", { name: "Agents and runs", exact: true })
		.click();
	const activity = page.getByRole("region", { name: "Run activity" });
	for (const theme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
		for (const item of [
			activity.getByText("Awaiting review"),
			activity.getByRole("button", { name: "Approve exact task" }),
		]) {
			await expect(item).toBeVisible();
			const contrast = await item.evaluate((el) => {
				function luminance(rgb: string) {
					const [r, g, b] = Array.from(
						rgb.matchAll(/\d+(?:\.\d+)?/g),
						(match) => Number(match[0]) / 255,
					).map((c) =>
						c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
					);
					return 0.2126 * r + 0.7152 * g + 0.0722 * b;
				}
				const style = getComputedStyle(el),
					a = luminance(style.color),
					b = luminance(style.backgroundColor);
				return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
			});
			expect(contrast).toBeGreaterThanOrEqual(4.5);
		}
	}
	await activity.getByLabel("Show activity").selectOption("active");
	await expect(activity.getByText("No runs match this filter.")).toBeVisible();
	await page.getByRole("link", { name: /Review task creation/ }).click();
	await expect(page.locator("#run-1234")).toBeFocused();
});

test("Studio adapts uploaded geometry and improves a low-visibility static scene", async ({
	page,
}) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], knowledgeEnabled: true } }),
	);
	await page.route(root + "/studio", (r) => r.fulfill({ json: [] }));
	await page.route(root + "/studio/images", (r) =>
		r.fulfill({ json: { enabled: false, model: "" } }),
	);
	await page.goto("/workbench/");
	await page
		.getByRole("button", { name: "Creative Studio", exact: true })
		.click();
	const studio = page.locator("section.creative-studio");
	await studio.getByLabel("Import scene or project").setInputFiles({
		name: "scene.svg",
		mimeType: "image/svg+xml",
		buffer: Buffer.from(
			'<svg viewBox="0 0 100 100"><title>Night</title><circle cx="40" cy="50" r="6" fill="#182939"/></svg>',
		),
	});
	await expect(studio.getByLabel("Title", { exact: true })).toHaveValue(
		"Night",
	);
	await studio.getByRole("button", { name: "Check scene frames" }).click();
	await expect(studio.getByRole("status")).toContainText(
		"2 initial defects · 0 repair attempts",
	);
	await studio.getByRole("button", { name: "Try visual repairs" }).click();
	await expect(studio.getByRole("status")).toContainText(
		"2 initial defects · 1 repair attempt. Contrast and motion checks passed.",
	);
	await studio.getByRole("button", { name: "Check scene frames" }).click();
	await expect(studio.getByRole("status")).toContainText("0 initial defects");
	await studio.getByText("Art direction").click();
	await studio.getByRole("button", { name: "Orchid" }).click();
	await studio.getByRole("button", { name: "Play from start" }).click();
	await studio.getByRole("button", { name: "Pause preview" }).click();
	await expect(
		studio.getByRole("button", { name: "Play from start" }),
	).toBeVisible();
});

test("GitHub saves a preview before dispatch and renders the approved issue receipt", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const root = `${base}/integrations/github`;
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({
			json: { threads: [], routes: ["local"], agentsEnabled: true },
		}),
	);
	await page.route(`${base}/integrations/chat-sources`, (r) =>
		r.fulfill({ json: { sources: [], routes: ["local"] } }),
	);
	let preview = false,
		approved = false;
	const repository = "demo/test";
	const proposal = {
		id: "e1baf0ee-e52d-4a23-993e-5b8fbbeee588",
		repository,
		title: "Broken login",
		body: "Reproduction steps",
		state: "preview",
		url: "",
	};
	await page.route(root, (r) =>
		r.fulfill({
			json: {
				enabled: true,
				repository,
				linked: true,
				proposals: preview ? [proposal] : [],
			},
		}),
	);
	await page.route(`${root}/ask`, (r) => {
		expect(r.request().postDataJSON().request).toContain("Broken login");
		preview = true;
		return r.fulfill({ json: { issues: [], proposal } });
	});
	await page.route(`${root}/approve/${proposal.id}`, (r) => {
		expect(r.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
		approved = true;
		proposal.state = "complete";
		proposal.url = "https://github.com/demo/test/issues/1";
		return r.fulfill({ json: proposal });
	});
	await page.goto("/workbench/");
	await page
		.getByLabel("Message", { exact: true })
		.fill("Create an issue for Broken login\nReproduction steps");
	await page
		.getByRole("button", { name: "Connected apps", exact: true })
		.click();
	await page
		.getByRole("button", { name: "GitHub activity", exact: true })
		.click();
	await page.getByLabel("Planner model").selectOption("local");
	await page.getByRole("button", { name: "Run request" }).click();
	await expect(
		page.getByText("Reproduction steps", { exact: true }),
	).toBeVisible();
	expect(approved).toBe(false);
	await page.getByRole("button", { name: "Approve issue creation" }).click();
	await expect(
		page.getByRole("link", { name: "Open created issue" }),
	).toHaveAttribute(
		"href",
		proposal.url || "https://github.com/demo/test/issues/1",
	);
});

test("the question index moves focus and returns to the latest reply without losing a draft", async ({
	page,
}) => {
	await ready(page, [first]);
	const id = "10000000-0000-4000-8000-000000000011";
	const turns = Array.from({ length: 12 }, (_, i) => ({
		id: String(i),
		question: "Question number " + (i + 1),
		answer: "Test response",
		state: "completed",
		route: "desk",
	}));
	await page.route("**/conversations", (r) =>
		r.fulfill({
			json: { threads: [{ id, title: "Long conversation" }], routes: ["desk"] },
		}),
	);
	await page.route("**/conversations/" + id, (r) =>
		r.fulfill({ json: { revision: 24, turns } }),
	);
	await page.route("**/conversations/*/events?*", (r) =>
		r.fulfill({ contentType: "text/event-stream", body: "retry: 1500\n\n" }),
	);
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	await page.locator("#chat-message").fill("Next question");
	await page.getByRole("button", { name: "12 questions" }).click();
	const picker = page.getByRole("dialog", { name: "Jump to a question" });
	await picker.getByRole("button", { name: /Question number 2$/ }).click();
	await expect(picker).toBeHidden();
	await expect(page.locator(".turn").nth(1)).toBeFocused();
	await expect(page.locator(".turn").nth(1)).toBeInViewport();
	await page.getByRole("button", { name: "Latest reply" }).click();
	await expect(page.locator(".turn").last()).toBeInViewport();
	await expect(page.locator("#chat-message")).toHaveValue("Next question");
});

test("motion respects the OS, sound requires consent and chat survives missing WebGL", async ({
	page,
}) => {
	await ready(page, [first]);
	await page.route("**/api/workspaces/*/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["local"], presets: {} } }),
	);
	await page.addInitScript(() => {
		Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
			value: () => null,
		});
		const create = AudioContext.prototype.createOscillator;
		AudioContext.prototype.createOscillator = function () {
			document.body.dataset.notes = String(
				Number(document.body.dataset.notes || 0) + 1,
			);
			return create.call(this);
		};
	});
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/workbench/");
	const sound = page.getByRole("button", { name: "Interface sounds" }),
		motion = page.getByRole("button", { name: "Interface motion" });
	await expect(page.locator(".sculpture")).toBeAttached();
	await expect(page.locator(".sculpture")).toHaveCSS("opacity", "0");
	await page.getByLabel("Message", { exact: true }).fill("Test draft");
	await expect(sound).toHaveAttribute("aria-pressed", "false");
	await motion.click();
	await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
	await expect(page.locator("body")).not.toHaveAttribute("data-notes", /.+/);
	await sound.click();
	await expect(sound).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator("body")).toHaveAttribute("data-notes", "3");
	await page.getByRole("button", { name: "Hide sidebar" }).click();
	await expect(page.locator("body")).toHaveAttribute("data-notes", "4");
	await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
		"Test draft",
	);
	await page.reload();
	await expect(motion).toHaveAttribute("aria-pressed", "false");
	await expect(sound).toHaveAttribute("aria-pressed", "false");
	await motion.click();
	await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(motion).toBeDisabled();
	await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
	await page.setViewportSize({ width: 320, height: 700 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
});

test("workspace navigation keeps the chat draft and fits a phone", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const threads = ["Morning briefing", "Quarterly report", "Design review"].map(
		(title, i) => ({ id: `10000000-0000-4000-8000-00000000001${i}`, title }),
	);
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({
			json: {
				threads,
				routes: ["local"],
				presets: {},
				agentsEnabled: true,
				publicResearch: true,
				knowledgeEnabled: true,
			},
		}),
	);
	await page.route(`${base}/conversations/${threads[0].id}`, (r) =>
		r.fulfill({ json: { revision: 0, turns: [] } }),
	);
	await page.goto("/workbench/");
	await page
		.getByRole("button", { name: "New conversation", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "What needs doing?" }),
	).toBeVisible();
	await page.emulateMedia({ colorScheme: "dark" });
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: info.outputPath("desktop.png"),
		animations: "disabled",
	});
	await page
		.getByLabel("Message", { exact: true })
		.fill("Compare both reports");
	await page.getByRole("button", { name: "Research a topic" }).click();
	await expect(page.getByLabel("Search English Wikipedia")).toBeVisible();
	await expect(page.getByLabel("Search English Wikipedia")).toHaveValue(
		"Compare both reports",
	);
	await page.getByRole("button", { name: "Chat", exact: true }).click();
	await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
		"Compare both reports",
	);
	await page.getByLabel("Model route").selectOption("local");
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole("button", { name: "Workspace menu" }).click();
	await page.getByRole("button", { name: "Public web research" }).click();
	await expect(page.getByLabel("Search English Wikipedia")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Workspace menu" }),
	).toHaveAttribute("aria-expanded", "false");
	await page.getByRole("button", { name: "Workspace menu" }).click();
	await page
		.getByRole("button", { name: "New conversation", exact: true })
		.click();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await expect(page.getByLabel("Model route")).toHaveValue("local");
	await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
	await page.screenshot({
		path: info.outputPath("mobile.png"),
		animations: "disabled",
	});
});

test("chat reads only the selected app and keeps private results out of ordinary chat", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const feed = "40000000-0000-4000-8000-000000000003";
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route(`${base}/integrations/chat-sources`, (r) =>
		r.fulfill({
			json: {
				sources: [
					{
						id: feed,
						provider: "gmail",
						label: "Personal inbox",
						fixture: true,
						ready: true,
						syncedAt: "2026-11-27T12:00:00Z",
					},
				],
				routes: ["desk"],
			},
		}),
	);
	let attempts = 0;
	await page.route(`${base}/integrations/chat-read`, async (r) => {
		expect(await r.request().headerValue(session.csrfHeader)).toBe(
			session.csrfToken,
		);
		expect(r.request().postDataJSON()).toEqual({
			feed,
			route: "desk",
			question: "List my latest subjects",
		});
		attempts++;
		if (attempts > 1) return r.fulfill({ status: 409 });
		return r.fulfill({
			json: {
				action: "read_recent",
				provider: "gmail",
				fixture: true,
				label: "Personal inbox",
				syncedAt: "2026-11-27T12:00:00Z",
				items: [{ stamp: "1", summary: "Synthetic subject" }],
			},
		});
	});
	await page.goto("/workbench/");
	await page
		.getByLabel("Message", { exact: true })
		.fill("List my latest subjects");
	await page
		.getByRole("button", { name: "Connected apps", exact: true })
		.click();
	await expect(
		page.getByRole("button", { name: "Run app request" }),
	).toBeDisabled();
	await page.getByLabel("App account").selectOption(feed);
	await page.getByLabel("Planner model").selectOption("desk");
	await page.getByRole("button", { name: "Run app request" }).click();
	await expect(page.getByRole("region", { name: "App result" })).toContainText(
		"Synthetic subject",
	);
	await page.getByRole("button", { name: "Run app request" }).click();
	await expect(page.getByRole("alert")).toContainText("Refresh the account");
	await expect(page.getByText("Synthetic subject")).toHaveCount(0);
	await page.getByRole("button", { name: "Back to chat" }).click();
	await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
		"List my latest subjects",
	);
});

test("agent approval binds the displayed task; an uncertain write offers only reconciliation", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const runId = "20000000-0000-4000-8000-000000000099";
	let state = "waiting";
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(`${base}/agents`, (r) =>
		r.fulfill({
			json: {
				agents: [],
				routes: [],
				available: true,
				provider: "sandbox-tasks",
				connection: { active: true },
				runs: [
					{
						id: runId,
						goal: "Draft review task",
						version: 1,
						state,
						steps: 1,
						title: "Review proposal",
						resource: "personal",
						digest: "fixed-digest",
						outcome: "",
						receipt: state === "completed" ? "task-1" : null,
					},
				],
			},
		}),
	);
	await page.route(`${base}/agents/runs/${runId}/decision`, async (r) => {
		const command = r.request().postDataJSON();
		expect(await r.request().headerValue(session.csrfHeader)).toBe(
			session.csrfToken,
		);
		expect(command).toEqual({
			operation: state === "waiting" ? "approve" : "reconcile",
			digest: "fixed-digest",
		});
		state = state === "waiting" ? "unknown" : "completed";
		await r.fulfill({ status: 200, body: "" });
	});
	await page.goto("/workbench/");
	await page.getByText("Agents and runs", { exact: true }).click();
	const inbox = page.getByRole("region", { name: "Needs you" });
	await inbox.getByRole("link", { name: /Review task creation/ }).click();
	await expect(page).toHaveURL(new RegExp(`#run-${runId}$`));
	await expect(
		page.getByText("Task title: Review proposal · List: personal"),
	).toBeVisible();
	await page.getByRole("button", { name: "Approve exact task" }).click();
	await expect(
		page.getByRole("button", { name: "Approve exact task" }),
	).toHaveCount(0);
	await page.getByRole("button", { name: "Recheck provider receipt" }).click();
	await expect(page.getByText("Provider receipt: task-1")).toBeVisible();
	await expect(inbox.getByRole("link")).toHaveCount(0);
});

test("engine run uses the displayed override and runner recovery explains the device grant", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const agent = "10000000-0000-4000-8000-000000000024";
	const device = "10000000-0000-4000-8000-000000000025";
	const thread = "10000000-0000-4000-8000-000000000026";
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({
			json: {
				agentsEnabled: true,
				threads: [{ id: thread, title: "Weekly review" }],
				routes: [],
			},
		}),
	);
	await page.route(`${base}/conversations/${thread}`, (r) =>
		r.fulfill({ json: { id: thread, title: "Weekly review", turns: [] } }),
	);
	await page.route(`${base}/runners`, (r) =>
		r.fulfill({
			json: {
				devices: [
					{
						id: device,
						state: "active",
						online: false,
						folder: true,
						browser: false,
					},
				],
				jobs: [
					{
						id: "old-job",
						device,
						kind: "inventory",
						state: "failed",
						failureReason: "folder-changed",
					},
				],
			},
		}),
	);
	await page.route(`${base}/agents`, (r) =>
		r.fulfill({
			json: {
				agents: [{ id: agent, name: "Reviewer", version: 1 }],
				routes: [],
				connection: { active: true },
				runs: [],
			},
		}),
	);
	await page.route(`${base}/agents/${agent}/engines`, (r) =>
		r.fulfill({
			json: {
				accounts: [
					{
						id: device,
						label: "Work plan",
						provider: "chatgpt-plan",
						active: true,
						online: true,
						generation: 3,
						models: ["fast", "deep"],
						remainingPercent: 0,
						windowMinutes: 300,
						observedAt: "2026-11-27T01:00:00Z",
					},
				],
				choices: [
					{ thread: null, connection: device, model: "fast" },
					{ thread, connection: device, model: "deep" },
				],
				receipts: [],
			},
		}),
	);
	await page.route(`${base}/agents/${agent}/engine-runs`, (r) => {
		expect(r.request().postDataJSON().expected).toEqual({
			connection: device,
			model: "deep",
			generation: 3,
		});
		return r.fulfill({ status: 409 });
	});
	await page.goto("/workbench/");
	await page.getByText("My devices", { exact: true }).click();
	await page.getByLabel("Show devices").selectOption("paint");
	await expect(page.getByText(/No recent heartbeat/)).toHaveCount(0);
	await page.getByLabel("Show devices").selectOption("all");
	await expect(page.getByText(/No recent heartbeat/)).toBeVisible();
	await expect(page.getByText(/The granted folder moved/)).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Count files" }),
	).toBeDisabled();
	await page.getByText("Agents and runs", { exact: true }).click();
	await page.getByRole("button", { name: /^Reviewer .*v1/ }).click();
	await page.getByText("Connected engines", { exact: true }).click();
	await expect(
		page.getByText(/Next engine run · Work plan fast · Agent default/),
	).toBeVisible();
	await expect(page.getByText(/0% remaining in the 300-minute/)).toBeVisible();
	await page.getByLabel("Applies to").selectOption(thread);
	await expect(
		page.getByText(/Next engine run · Work plan deep · Conversation override/),
	).toBeVisible();
	await page.getByLabel("Task for the selected engine").fill("Review");
	await page.getByRole("button", { name: "Run selected engine" }).click();
	await expect(
		page.getByText(/Review the refreshed selection and receipt/),
	).toBeVisible();
});

test("workbench resolves presets and shows public source coverage", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({
			json: {
				threads: [],
				routes: ["desk"],
				presets: { local: "desk" },
				publicResearch: true,
			},
		}),
	);
	await page.route(`${base}/research`, async (r) => {
		expect(r.request().postDataJSON()).toEqual({ query: "Earth", fresh: true });
		expect(await r.request().headerValue(session.csrfHeader)).toBe(
			session.csrfToken,
		);
		await r.fulfill({
			json: {
				discovered: 4,
				attempted: 3,
				fetched: 1,
				citations: [
					{
						title: "Earth",
						quote: "Earth is a planet.",
						requestedUrl: "https://en.wikipedia.org/wiki/Earth",
						finalUrl: "https://en.wikipedia.org/wiki/Earth",
						observedAt: "2026-11-22T00:00:00Z",
						cached: false,
					},
				],
			},
		});
	});
	await page.goto("/workbench/");
	await page.getByLabel("Model route").selectOption("@local");
	await page.getByText("Public web research", { exact: true }).click();
	await page.getByLabel("Search English Wikipedia").fill("Earth");
	await page.getByLabel("Fetch fresh pages").check();
	await page.getByRole("button", { name: "Search sources" }).click();
	await expect(
		page.getByText("Read 1 of 4 discovered pages. Attempted 3."),
	).toBeVisible();
	await page.getByRole("button", { name: "Save passage" }).click();
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: "Export sources" }).click();
	expect((await download).suggestedFilename()).toBe("zincc-sources.txt");
	await page.getByText("Review saved passages").click();
	await page.getByRole("button", { name: "Remove passage" }).click();
	await expect(
		page.getByRole("button", { name: "Export sources" }),
	).toBeDisabled();
	await expect(page.getByRole("link", { name: "Earth" })).toHaveAttribute(
		"href",
		"https://en.wikipedia.org/wiki/Earth",
	);
});

test("replay resumes from the snapshot, ignores duplicate deltas and recovers an expired cursor", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}/conversations`;
	const id = "10000000-0000-4000-8000-000000000001";
	const turn = {
		id: "20000000-0000-4000-8000-000000000001",
		route: "demo",
		question: "Status?",
		answer: "",
		state: "running",
	};
	await page.route(base, (r) =>
		r.fulfill({
			json: { threads: [{ id, title: "Status?" }], routes: ["demo"] },
		}),
	);
	let snapshots = 0;
	await page.route(`${base}/${id}`, (r) => {
		snapshots++;
		return r.fulfill({
			json:
				snapshots === 1
					? { revision: 1, turns: [turn] }
					: {
							revision: 150,
							turns: [{ ...turn, answer: "Saved reply", state: "interrupted" }],
						},
		});
	});
	const event = {
		seq: 2,
		turnId: turn.id,
		kind: "delta",
		body: "Café",
		route: "demo",
		at: "2026-11-21T01:00:00Z",
	};
	const frame = `id: 2\nevent: turn.v1\ndata: ${JSON.stringify(event)}\n\n`;
	await page.route(`${base}/${id}/events?after=1`, (r) =>
		r.fulfill({ contentType: "text/event-stream", body: frame + frame }),
	);
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(`${base}/${id}/events?after=2`, async (r) => {
		await gate;
		await r.fulfill({ status: 410 });
	});
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	await expect(page.getByText("Café", { exact: true })).toBeVisible();
	release();
	await expect(page.getByText("Response interrupted")).toBeVisible();
	await page.getByRole("button", { name: "Edit question" }).click();
	await expect(page.locator("#chat-message")).toHaveValue(turn.question);
	await expect(page.getByText("Saved reply")).toBeVisible();
});

test("a partial code example stays inert and malformed replay recovers the saved turn", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}/conversations`;
	const id = "10000000-0000-4000-8000-000000000004";
	const turn = {
		id: "turn-4",
		route: "demo",
		question: "Show an example",
		answer: "",
		state: "running",
	};
	const example = "<button>example</button>";
	const partial = "Example\n```html\n" + example;
	await page.route(base, (r) =>
		r.fulfill({
			json: { threads: [{ id, title: turn.question }], routes: ["demo"] },
		}),
	);
	let reads = 0;
	await page.route(`${base}/${id}`, (r) =>
		r.fulfill({
			json:
				++reads === 1
					? { revision: 1, turns: [turn] }
					: {
							revision: 4,
							turns: [
								{
									...turn,
									answer: partial + "\n```\nRecovered reply",
									state: "completed",
								},
							],
						},
		}),
	);
	await page.route(`${base}/${id}/events?after=1`, (r) =>
		r.fulfill({
			contentType: "text/event-stream",
			body: `id:2\r\nevent:turn.v1\r\ndata:{"seq":2,"turnId":"turn-4",\r\ndata:"route":"demo","kind":"delta","body":${JSON.stringify(partial)}}\r\n\r\n`,
		}),
	);
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route(`${base}/${id}/events?after=2`, async (r) => {
		await gate;
		await r.fulfill({
			contentType: "text/event-stream",
			body: "event:turn.v1\ndata:{broken}\n\n",
		});
	});
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	await expect(page.locator("pre code")).toHaveText(example);
	await expect(
		page.getByRole("button", { name: "example", exact: true }),
	).toHaveCount(0);
	release();
	await expect(page.getByText("Recovered reply")).toBeVisible();
	await expect(page.locator("pre code")).toHaveCount(1);
});

test("assistant replies present structured content safely on desktop and mobile", async ({
	page,
	context,
}, info) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}/conversations`;
	const id = "10000000-0000-4000-8000-000000000007";
	const answer = [
		"# Release review",
		"Two changes need **review** before the next release.",
		"",
		"| Area | Next step |",
		"| --- | --- |",
		"| Inbox | Verify reply formatting |",
		"| Calendar | Confirm time zone |",
		"",
		"1. Open the [release notes](https://example.org/notes).",
		"2. Run the smoke check.",
		"",
		"```sh",
		"pnpm build",
		"```",
		"",
		"[invalid](javascript:noop) ![Diagram](https://example.org/tracker.png) <button>literal</button>",
	].join("\n");
	await page.route(base, (r) =>
		r.fulfill({
			json: {
				threads: [{ id, title: "Review this release" }],
				routes: ["demo"],
			},
		}),
	);
	await page.route(base + "/" + id, (r) =>
		r.fulfill({
			json: {
				revision: 2,
				turns: [
					{
						id: "t-1",
						route: "demo",
						question: "Review this release",
						state: "completed",
						answer,
					},
				],
			},
		}),
	);
	let external = 0;
	await page.route("https://example.org/**", (r) => {
		external++;
		return r.abort();
	});
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	const body = page.locator(".answer-prose");
	await expect(
		body.getByRole("heading", { name: "Release review" }),
	).toBeVisible();
	await expect(body.getByRole("columnheader")).toHaveCount(2);
	await expect(body.getByRole("listitem")).toHaveCount(2);
	await expect(body.locator("strong")).toHaveText("review");
	await expect(body.getByRole("link")).toHaveCount(1);
	await expect(body.getByRole("img")).toHaveCount(0);
	await expect(body.getByRole("button", { name: "literal" })).toHaveCount(0);
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await body.getByRole("button", { name: "Wrap" }).click();
	await expect(body.locator("pre")).toHaveCSS("white-space", "pre-wrap");
	await body.getByRole("button", { name: "Copy code" }).click();
	await expect(body.getByRole("button", { name: "Copied" })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		"pnpm build",
	);
	await page.getByRole("button", { name: "Copy reply" }).click();
	expect(
		(await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
			"\r\n",
			"\n",
		),
	).toBe(answer);
	const top = await body
		.getByRole("heading", { name: "Release review" })
		.boundingBox();
	const bottom = await body.locator("figure").boundingBox();
	if (!top || !bottom) throw Error("Reply missing from the viewport");
	await page.screenshot({
		path: info.outputPath("assistant-reply.png"),
		clip: {
			x: top.x - 12,
			y: top.y - 12,
			width: bottom.width + 24,
			height: bottom.y + bottom.height - top.y + 24,
		},
	});
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(
		body.getByRole("cell", { name: "Confirm time zone" }),
	).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	expect(external).toBe(0);
});

test("workflow extraction preserves a date the model cannot fill and explains a timeout", async ({
	page,
}) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}`;
	await page.route(root + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["demo"], agentsEnabled: true } }),
	);
	await page.route(root + "/integrations/workflows", (r) =>
		r.fulfill({
			json: {
				providers: {},
				cases: [],
				catalog: [
					{
						id: "sales",
						name: "Sales",
						description: "",
						referenceLabel: "Account",
						fields: [{ key: "date", label: "Follow-up date", type: "date" }],
					},
				],
			},
		}),
	);
	let calls = 0;
	await page.route(root + "/integrations/workflows/interpret", (r) =>
		++calls === 1
			? r.fulfill({ json: { reference: "Test account", date: "tomorrow" } })
			: r.fulfill({ status: 504, json: {} }),
	);
	await page.goto("/workbench/");
	await page
		.getByRole("button", { name: "Workflow packs", exact: true })
		.click();
	await page
		.getByRole("searchbox", { name: "Find a workflow" })
		.fill("unavailable workflow");
	await expect(page.getByText("No matching workflows.")).toBeVisible();
	await page.getByRole("searchbox", { name: "Find a workflow" }).fill("Sales");
	await page.getByRole("button", { name: "Connected destinations" }).click();
	await expect(page.getByText("No matching workflows.")).toBeVisible();
	await page.getByRole("button", { name: "Connected destinations" }).click();
	await page.getByRole("button", { name: "Sales", exact: true }).click();
	await page.getByLabel("Follow-up date").fill("2027-01-01");
	await page.getByText("Draft fields from a brief", { exact: true }).click();
	await page
		.getByLabel("Brief sent to the selected model")
		.fill("Test account tomorrow");
	await page.locator('select[name="route"]').selectOption("demo");
	const extract = page.getByRole("button", { name: "Extract draft fields" });
	await extract.click();
	await expect(page.getByText(/Filled 1 field from your brief/)).toBeVisible();
	await expect(page.getByLabel("Follow-up date")).toHaveValue("2027-01-01");
	await extract.click();
	await expect(page.getByRole("alert")).toContainText("timed out");
	await expect(page.getByText(/Filled 1 field from your brief/)).toHaveCount(0);
	await expect(page.locator('input[name="reference"]')).toHaveValue(
		"Test account",
	);
});

test("uncertain message delivery retries the same command with CSRF", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}/conversations`;
	await page.route(base, (r) =>
		r.fulfill({ json: { threads: [], routes: ["demo"] } }),
	);
	await page.route(`${base}/*/events?*`, (r) =>
		r.fulfill({ contentType: "text/event-stream", body: "retry: 1500\n\n" }),
	);
	const sent: unknown[] = [];
	await page.route(`${base}/*/turns`, async (r) => {
		sent.push(r.request().postDataJSON());
		expect(await r.request().headerValue("X-CSRF-TOKEN")).toBe(
			session.csrfToken,
		);
		if (sent.length === 1) return r.abort("failed");
		return r.fulfill({ status: 204 });
	});
	await page.route(`${base}/*`, (r) =>
		r.fulfill({
			json: {
				revision: 2,
				turns: [
					{
						id: "20000000-0000-4000-8000-000000000002",
						question: "Hello",
						answer: "Hello back",
						state: "completed",
						route: "demo",
					},
				],
			},
		}),
	);
	await page.goto("/workbench/");
	await page.getByLabel("Model route").selectOption("demo");
	await page.getByLabel("Message", { exact: true }).fill("Hello");
	await page.getByRole("button", { name: "Send message" }).click();
	await page.getByRole("button", { name: "Retry message" }).click();
	await expect(page.getByText("Hello back")).toBeVisible();
	expect(sent).toHaveLength(2);
	expect(sent[1]).toEqual(sent[0]);
});

test("a reopened chat uses its own last route and requires a choice if that route retired", async ({
	page,
}) => {
	await ready(page, [first]);
	const root = `**/api/workspaces/${first.workspaceId}/conversations`;
	const active = "10000000-0000-4000-8000-000000000081";
	const retired = "10000000-0000-4000-8000-000000000082";
	const routeById = new Map([
		[active, "local"],
		[retired, "archived"],
	]);
	await page.route(root, (r) =>
		r.fulfill({
			json: {
				threads: [
					{ id: active, title: "Local analysis" },
					{ id: retired, title: "Archived report" },
				],
				routes: ["local", "desk", "alternate"],
				presets: { fast: "desk" },
			},
		}),
	);
	const dispatched: string[] = [];
	for (const id of routeById.keys()) {
		await page.route(root + "/" + id, (r) =>
			r.fulfill({
				json: {
					revision: 2,
					turns: [
						{
							id: "1",
							route: routeById.get(id),
							question: "Earlier work",
							answer: "Saved answer",
							state: "completed",
						},
					],
				},
			}),
		);
		await page.route(root + "/" + id + "/events?*", (r) =>
			r.fulfill({ contentType: "text/event-stream", body: "retry: 2000\n\n" }),
		);
		await page.route(root + "/" + id + "/turns", (r) => {
			const route = r.request().postDataJSON().route;
			dispatched.push(route);
			routeById.set(id, route);
			return r.fulfill({ status: 202, json: {} });
		});
	}
	await page.goto("/workbench/");
	const picker = page.getByLabel("Model route");
	await picker.selectOption("@fast");
	await page
		.getByRole("button", { name: "Local analysis", exact: true })
		.click();
	await expect(picker).toHaveValue("local");
	await expect(
		page.getByText("Continuing with local", { exact: false }),
	).toBeVisible();
	await page.getByLabel("Message", { exact: true }).fill("Continue analysis");
	await page.getByRole("button", { name: "Send message" }).click();
	await expect.poll(() => dispatched).toEqual(["local"]);
	await page
		.getByRole("button", { name: "Archived report", exact: true })
		.click();
	await expect(page.getByText(/This chat last used archived/)).toBeVisible();
	await expect(picker).toHaveValue("");
	await page.getByLabel("Message", { exact: true }).fill("Finish the report");
	await page.getByRole("button", { name: "Send message" }).click();
	await expect(picker).toBeFocused();
	await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
		"Finish the report",
	);
	expect(dispatched).toEqual(["local"]);
	await picker.selectOption("alternate");
	await page.getByRole("button", { name: "Send message" }).click();
	await expect.poll(() => dispatched).toEqual(["local", "alternate"]);
	await page
		.getByRole("button", { name: "New conversation", exact: true })
		.click();
	await expect(picker).toHaveValue("@fast");
	await page.reload();
	await page
		.getByRole("button", { name: "Archived report", exact: true })
		.click();
	await expect(picker).toHaveValue("alternate");
});

test("reading older replies reveals a way back to the latest and routes stay workspace-local", async ({
	page,
}) => {
	await ready(page);
	const id = "10000000-0000-4000-8000-000000000020";
	for (const w of [first, second]) {
		await page.route(`**/api/workspaces/${w.workspaceId}/conversations`, (r) =>
			r.fulfill({
				json: {
					threads: w === first ? [{ id, title: "Reading backlog" }] : [],
					routes: ["desk"],
				},
			}),
		);
	}
	const turns = Array.from({ length: 20 }, (_, i) => ({
		id: String(i),
		route: "desk",
		question: `Question ${i}`,
		answer: `Saved answer ${i}`,
		state: "completed",
	}));
	await page.route(`**/conversations/${id}`, (r) =>
		r.fulfill({ json: { revision: 60, turns } }),
	);
	await page.route(`**/conversations/${id}/events?*`, (r) =>
		r.fulfill({ contentType: "text/event-stream", body: "retry: 1500\n\n" }),
	);
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	await expect(page.getByText("Saved answer 19")).toBeInViewport();
	await page.getByLabel("Model route").selectOption("desk");
	await page.locator(".transcript").evaluate((el) => {
		el.scrollTop = 0;
	});
	await page.getByRole("button", { name: "Latest reply" }).click();
	await expect(page.getByText("Saved answer 19")).toBeInViewport();
	await expect(page.getByRole("button", { name: "Latest reply" })).toHaveCount(
		0,
	);
	await page
		.getByRole("combobox", { name: "Switch workspace" })
		.selectOption(second.workspaceId);
	await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
	await expect(page.getByLabel("Model route")).toHaveValue("");
});

test("connection views preserve a draft while showing current run receipts", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	await page.route(base + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(base + "/integrations", (r) =>
		r.fulfill({
			json: {
				feeds: [],
				catalog: [],
				installed: [],
				routines: [],
				available: ["gmail"],
				taskGrants: [],
				history: [
					{
						id: "run-1",
						name: "Morning digest",
						state: "complete",
						created_at: "2026-12-04T01:00:00Z",
						receipt: "Three updates",
					},
				],
			},
		}),
	);
	await page.goto("/workbench/");
	await page
		.getByRole("button", { name: "Connections and routines", exact: true })
		.click();
	await page.getByLabel("Account label").fill("Personal inbox");
	await page.getByRole("button", { name: "Receipts 1" }).click();
	await expect(page.getByText("Three updates")).toBeVisible();
	await expect(page.getByLabel("Account label")).toBeHidden();
	await page.getByRole("button", { name: "Routines 0" }).click();
	await expect(
		page.getByRole("heading", { name: "Your routines" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Apps 4" }).click();
	await expect(page.getByLabel("Account label")).toHaveValue("Personal inbox");
});

test("signed-out visitor can reach sign-in by keyboard", async ({
	page,
}, info) => {
	await page.route("**/api/session", (r) => r.fulfill({ status: 401 }));
	await page.goto("/workbench/");
	const login = page.getByRole("link", { name: "Sign in", exact: true });
	await expect(login).toHaveAttribute("href", "/oauth2/authorization/zincc");
	await page.keyboard.press("Tab");
	await expect(
		page.getByRole("link", { name: "Skip to content" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");
	await expect(login).toBeFocused();
	await page.screenshot({
		path: info.outputPath("sign-in.png"),
		animations: "disabled",
	});
});

test("keyboard workspace switch rechecks access and renders the current role", async ({
	page,
}) => {
	await ready(page);
	await page.goto("/workbench/");
	await expect(page.getByText("owner", { exact: true })).toBeVisible();
	const picker = page.getByRole("combobox", { name: "Switch workspace" });
	await picker.focus();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
	await expect(page.getByText("member", { exact: true })).toBeVisible();
	await expect(page.getByText("owner", { exact: true })).toHaveCount(0);
	await page.setViewportSize({ width: 360, height: 780 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
});

test("account switch signs out with CSRF before asking for a provider account", async ({
	page,
}) => {
	await ready(page);
	await page.route("**/api/logout", async (r) => {
		expect(r.request().method()).toBe("POST");
		expect(await r.request().headerValue("X-CSRF-TOKEN")).toBe(
			session.csrfToken,
		);
		await r.fulfill({ status: 204 });
	});
	await page.route("**/oauth2/authorization/zincc?account=switch", (r) =>
		r.fulfill({ body: "Provider account selection" }),
	);
	await page.goto("/workbench/");
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page
		.getByRole("button", { name: "Switch account", exact: true })
		.click();
	await expect(page).toHaveURL(/account=switch/);
});

test("empty directory and revoked workspace offer a refresh", async ({
	page,
}) => {
	await ready(page, [first]);
	await page.route(`**/api/workspaces/${first.workspaceId}`, (r) =>
		r.fulfill({ status: 404 }),
	);
	await page.goto("/workbench/");
	await expect(
		page.getByRole("heading", { name: "Workspace unavailable" }),
	).toBeVisible();
	await page.route("**/api/workspaces", (r) => r.fulfill({ json: [] }));
	await page.getByRole("button", { name: "Refresh workspaces" }).click();
	await expect(
		page.getByRole("heading", { name: "No workspaces assigned" }),
	).toBeVisible();
});

test("loading, invalid response and retry recover without exposing session data", async ({
	page,
}) => {
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/session", async (r) => {
		await gate;
		await r.fulfill({ json: {} });
	});
	await page.goto("/workbench/");
	await expect(page.getByRole("status")).toHaveText("Loading your workbench…");
	release();
	await expect(
		page.getByRole("heading", { name: "Couldn’t reach your workbench" }),
	).toBeVisible();
	await page.route("**/api/session", (r) =>
		r.fulfill({ json: { ...session, provisioned: false } }),
	);
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(
		page.getByRole("heading", { name: "Workspace access pending" }),
	).toBeVisible();
});

test("a conflicting team review can be retained with attribution and private memory stays editable", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const parent = "10000000-0000-4000-8000-000000000011";
	const child = "10000000-0000-4000-8000-000000000012";
	const noteId = "10000000-0000-4000-8000-000000000013";
	let state = "waiting",
		fact = "EUR",
		version = 1;
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(`${base}/agents`, (r) =>
		r.fulfill({
			json: {
				agents: [],
				routes: [],
				available: true,
				provider: "sandbox-tasks",
				connection: { active: true },
				runs: [
					{
						id: parent,
						goal: "Synthetic review",
						mode: "team",
						version: 1,
						steps: 0,
						state,
						outcome: "Review results",
					},
				],
				teamMembers: [
					{
						parentId: parent,
						childId: child,
						agentId: child,
						slot: 1,
						state: "completed",
						outcome: "Review A",
					},
				],
			},
		}),
	);
	await page.route(`${base}/agents/runs/${parent}/decision`, (r) => {
		expect(r.request().postDataJSON()).toEqual({
			operation: "select",
			digest: "all",
		});
		state = "completed";
		return r.fulfill({ status: 200 });
	});
	await page.route(/\/agents\/memory(?:\?.*)?$/, (r) => {
		if (r.request().method() === "POST") {
			const body = r.request().postDataJSON();
			expect(body.expectedVersion).toBe(version);
			fact = body.fact;
			version++;
			return r.fulfill({ status: 200 });
		}
		return r.fulfill({
			json: [
				{
					id: noteId,
					topic: "currency",
					fact,
					sourceId: parent,
					sourceGoal: "Synthetic review",
					revision: version,
				},
			],
		});
	});
	await page.goto("/workbench/");
	await page.getByText("Agents and runs", { exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Approve exact task" }),
	).toHaveCount(0);
	await page
		.getByRole("button", { name: "Keep all attributed reviews" })
		.click();
	await page.getByRole("button", { name: "Open private memory" }).click();
	await page.getByRole("button", { name: "Correct note" }).click();
	await page.getByLabel("Fact to remember").fill("GBP");
	await page.getByRole("button", { name: "Save correction" }).click();
	await expect(page.getByText("GBP", { exact: true })).toBeVisible();
});
test("submitting a team keeps the multiline brief and the selected local methods", async ({
	page,
}) => {
	await ready(page, [first]);
	const base = `**/api/workspaces/${first.workspaceId}`;
	const agents = ["Lead", "Editor", "Analyst"].map((name, i) => ({
		id: `10000000-0000-4000-8000-00000000000${i}`,
		name,
		version: 1,
		mine: true,
		route: "model",
	}));
	await page.route(`${base}/conversations`, (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(`${base}/agents`, (r) =>
		r.fulfill({
			json: {
				agents,
				routes: ["model"],
				available: true,
				provider: "sandbox-tasks",
				connection: { active: false },
				runs: [],
			},
		}),
	);
	const goal = "Launch review\n- [ ] Review copy\n- [ ] Verify totals";
	await page.route(`${base}/agents/${agents[0].id}/team`, (r) =>
		r.fulfill({ json: { id: r.request().postDataJSON().requestId } }),
	);
	await page.goto("/workbench/");
	await page.getByText("Agents and runs", { exact: true }).click();
	await page.getByRole("button", { name: /^Lead .*v1/ }).click();
	await page.getByLabel("Run mode").selectOption("team");
	await page.getByRole("checkbox", { name: "Editor", exact: true }).check();
	await page.getByRole("checkbox", { name: "Analyst", exact: true }).check();
	await page.getByLabel("Editor review method").selectOption("word-count");
	await page.getByLabel("Analyst review method").selectOption("checklist");
	await page.getByLabel("Goal", { exact: true }).fill(goal);
	const submitted = page.waitForRequest(
		(r) => r.method() === "POST" && r.url().endsWith("/team"),
	);
	await page.getByRole("button", { name: "Start run" }).click();
	expect((await submitted).postDataJSON()).toMatchObject({
		goal,
		reviewers: [agents[1].id, agents[2].id],
		checks: { [agents[1].id]: "word-count", [agents[2].id]: "checklist" },
	});
});

test("connector picker scopes setup and approval copy to the selected app", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const base = "**/api/workspaces/" + first.workspaceId;
	await page.route(base + "/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	await page.route(base + "/integrations", (r) =>
		r.fulfill({
			json: {
				available: ["gmail", "calendar"],
				catalog: [],
				installed: [],
				taskGrants: [],
				feeds: [
					{
						id: "one",
						label: "Design inbox",
						provider: "gmail",
						fixture: false,
						state: "ready",
					},
					{
						id: "two",
						label: "Practice inbox",
						provider: "gmail",
						fixture: true,
						state: "ready",
					},
				],
				dashboards: [],
				routines: [],
				history: [],
			},
		}),
	);
	await page.route(base + "/integrations/github", (r) =>
		r.fulfill({
			json: {
				enabled: true,
				linked: false,
				repository: "demo/test",
				proposals: [],
			},
		}),
	);
	await page.goto("/workbench/");
	await page
		.getByText("Connections and routines", { exact: true })
		.first()
		.click();
	await expect(page.getByText("Design inbox", { exact: true })).toBeVisible();
	await expect(page.getByText("Practice inbox", { exact: true })).toBeHidden();
	await page.getByText("Sample accounts · 1", { exact: true }).click();
	await expect(page.getByText("Practice inbox", { exact: true })).toBeVisible();
	await page
		.getByRole("searchbox", { name: "Search apps and actions" })
		.fill("channel");
	await expect(page.getByRole("radio")).toHaveCount(1);
	await expect(page.getByRole("region", { name: "Selected app" })).toBeHidden();
	await page.getByRole("radio", { name: /Slack/ }).check();
	await expect(page.getByLabel("Public channel ID")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Authorize account" }),
	).toBeDisabled();
	await page.getByLabel("Use sample account").check();
	await expect(
		page.getByRole("button", { name: "Add sample account" }),
	).toBeEnabled();
	await page.getByRole("searchbox").fill("no matching plugin");
	await page.getByRole("button", { name: "Clear search" }).click();
	await page.getByRole("radio", { name: /GitHub/ }).check();
	await expect(
		page.getByRole("button", { name: "Connect GitHub" }),
	).toBeVisible();
	await expect(page.getByLabel("Public channel ID")).toHaveCount(0);
	await page.getByRole("radio", { name: /Google Calendar/ }).check();
	await expect(page.getByLabel("Use sample account")).not.toBeChecked();
	await page.screenshot({
		path: info.outputPath("app-library.png"),
		animations: "disabled",
	});
	await page.getByText("Page sections", { exact: true }).click();
	await page
		.getByRole("navigation", { name: "Page sections" })
		.getByRole("button", { name: "Connected accounts", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: "Connected accounts", exact: true }),
	).toBeFocused();
});

test("selection sharing asks for the workspace and imports an unsent draft", async ({
	page,
}) => {
	await ready(page);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["local"] } }),
	);
	await page.addInitScript(() => {
		Object.defineProperty(window, "chrome", {
			value: {
				runtime: {
					sendMessage: async () => ({
						source: "example.org",
						text: "Synthetic heading",
					}),
				},
			},
			configurable: true,
		});
	});
	await page.goto("/workbench/#selection=00000000-0000-4000-8000-000000000003");
	await expect(page.getByLabel("Shared selection")).toContainText(
		"Alex in Design",
	);
	await page
		.getByRole("combobox", { name: "Switch workspace" })
		.selectOption(second.workspaceId);
	await expect(page.getByLabel("Shared selection")).toContainText(
		"Alex in Operations",
	);
	await page.getByRole("button", { name: "Import selection" }).click();
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toHaveValue("Selected text from example.org\n\nSynthetic heading");
	expect(new URL(page.url()).hash).toBe("");
	await page
		.getByRole("combobox", { name: "Switch workspace" })
		.selectOption(first.workspaceId);
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toHaveValue("");
});

test("tab return preserves a draft and invalidates it on a principal change", async ({
	page,
}) => {
	await ready(page, [first]);
	let actor = first.workspaceId;
	await page.route("**/api/session", (r) =>
		r.fulfill({ json: { ...session, actor } }),
	);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"] } }),
	);
	await page.goto("/workbench/");
	const box = page.getByRole("textbox", { name: "Message", exact: true });
	await box.fill("keep this draft");
	async function visible() {
		const validated = page.waitForResponse((r) =>
			r.url().endsWith("/api/workspaces"),
		);
		await page.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange")),
		);
		await validated;
	}
	await visible();
	await expect(box).toHaveValue("keep this draft");
	actor = second.workspaceId;
	await visible();
	await expect(box).toHaveValue("");
});

test("a reopened weather turn routes a location change without forwarding the previous answer", async ({
	page,
}) => {
	await ready(page, [first]);
	const id = "10000000-0000-4000-8000-000000000011";
	await page.route("**/conversations", (r) =>
		r.fulfill({
			json: {
				threads: [{ id, title: "Pune weather" }],
				routes: ["desk"],
				agentsEnabled: true,
			},
		}),
	);
	const prior = {
		id: "old",
		state: "completed",
		question: "what's the weather currently at pune",
		answer: "Private synthetic reading",
		assistance: "weather",
		route: "desk",
	};
	const turns = [prior];
	await page.route("**/conversations/" + id, (r) =>
		r.fulfill({ json: { revision: 2 * turns.length, turns } }),
	);
	await page.route("**/conversations/*/events?*", (r) =>
		r.fulfill({ contentType: "text/event-stream", body: "retry: 1500\n\n" }),
	);
	await page.route("**/integrations/chat-discovery", (r) => {
		expect(r.request().postDataJSON()).toEqual({
			question: "in delhi",
			route: "desk",
			previousAssistance: "weather",
		});
		return r.fulfill({ json: { kind: "weather", targets: [] } });
	});
	await page.route("**/conversations/*/turns", (r) => {
		const cmd = r.request().postDataJSON();
		expect(cmd).toMatchObject({
			question: "in delhi",
			assistance: "weather",
			revision: 2,
		});
		turns.push({
			...prior,
			id: cmd.turnId,
			question: cmd.question,
			answer: "Delhi, India",
		});
		return r.fulfill({ status: 204 });
	});
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	await expect(page.getByText(prior.answer)).toBeVisible();
	await page.locator("#chat-message").fill("in delhi");
	await page.locator("#chat-message").press("Enter");
	await expect(page.getByText("Delhi, India")).toBeVisible();
});
test("live bursts preserve the next draft, older reading position and final Markdown", async ({
	page,
}, info) => {
	await ready(page, [first]);
	const id = "10000000-0000-4000-8000-000000000027";
	const route = "design-assistant";
	const topic = "What should we prioritise before Friday’s launch?";
	const previous = {
		id: "old",
		route,
		question: "Review the team feedback.",
		answer:
			"## Feedback\n\n" +
			Array.from(
				{ length: 21 },
				(_, i) => "Session " + (i + 1) + " · Reviewed the invitation flow.",
			).join("\n\n") +
			"\n\n**Most common friction**\n\n- Invitations were hard to find on phones.\n- Two testers wanted a shorter setup guide.",
		state: "completed",
	};
	const firstChunk =
		"## Launch priorities\n\nStart with **onboarding**. Three testers missed the invitation step.";
	const more =
		" Make the invite link easier to find and check the mobile layout.";
	const final =
		"\n\n| Owner | Next step |\n| --- | --- |\n| Design | Update the invitation |\n| Engineering | Verify the mobile layout |";
	let token = "",
		stage = 0,
		posts = 0;
	let finish = () => {};
	const gate = new Promise<void>((resolve) => {
		finish = resolve;
	});
	await page.route("**/conversations", (r) =>
		r.fulfill({
			json: {
				threads: [{ id, title: "Launch review" }],
				routes: [route, "basic"],
				streamingRoutes: [route],
			},
		}),
	);
	await page.route("**/conversations/" + id, (r) =>
		r.fulfill({
			json:
				stage === 4
					? {
							revision: 6,
							turns: [
								previous,
								{
									id: token,
									question: topic,
									route,
									answer: firstChunk + more + final,
									state: "completed",
									progress: "Read feedback\nCompared findings",
								},
							],
						}
					: { revision: 2, turns: [previous] },
		}),
	);
	await page.route("**/conversations/*/turns", async (r) => {
		posts++;
		token = r.request().postDataJSON().turnId;
		await gate;
		await r.fulfill({ status: 204 });
	});
	await page.route("**/conversations/*/events?*", (r) => {
		const after = Number(new URL(r.request().url()).searchParams.get("after"));
		const rows = [topic, firstChunk, more, final]
			.slice(0, stage)
			.map((body, index) => ({
				seq: 3 + index,
				turnId: token,
				route,
				kind: ["started", "delta", "delta", "completed"][index],
				body,
				progress: "Read feedback\nCompared findings",
			}))
			.filter((row) => row.seq > after);
		return r.fulfill({
			contentType: "text/event-stream",
			body:
				"retry: 1500\n\n" +
				rows
					.map(
						(row) =>
							"id: " +
							row.seq +
							"\nevent: turn.v1\ndata: " +
							JSON.stringify(row) +
							"\n\n",
					)
					.join(""),
		});
	});
	await page.goto("/workbench/");
	await page.locator(".history button").first().click();
	const box = page.locator("#chat-message");
	await expect(page.getByLabel("Model route")).toHaveValue(route);
	await expect(
		page.locator('optgroup[label="Whole replies"] option'),
	).toHaveText("basic");
	await expect(page.locator(".route-note")).toContainText(
		"Streaming supported",
	);
	await box.fill(topic);
	await box.press("Enter");
	await expect(
		page.getByText("Sending request", { exact: true }),
	).toBeInViewport();
	await expect.poll(() => token).not.toBe("");
	const draft = "Can you turn that into a checklist?";
	await box.fill(draft);
	await box.press("Enter");
	expect(posts).toBe(1);
	stage = 1;
	await expect(page.locator(".live-state")).toHaveText("Working");
	stage = 2;
	const current = page.locator(".turn").last();
	await expect(current.locator("strong")).toHaveText("onboarding");
	await expect(page.locator(".live-state")).toHaveText("Writing");
	await expect(page.getByText(topic, { exact: true })).toHaveCount(1);
	await page.getByRole("button", { name: "Pause scrolling" }).click();
	await page.getByRole("button", { name: "Latest reply" }).click();
	await current.locator(".work-log summary").click();
	await expect(current.getByText("Read feedback")).toBeVisible();
	await page.screenshot({
		path: info.outputPath("chat-stream.png"),
		animations: "disabled",
	});
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: "dark" });
	await expect(box).toBeInViewport();
	await page.screenshot({
		path: info.outputPath("chat-stream-phone.png"),
		animations: "disabled",
	});
	const timeline = page.locator(".transcript");
	await timeline.evaluate((el) => {
		el.scrollTop = 0;
	});
	const back = page.getByRole("button", { name: "Latest reply" });
	await expect(back).toBeVisible();
	stage = 3;
	await expect(current.locator(".answer-prose")).toContainText(
		"check the mobile layout.",
	);
	await expect(
		page.getByText(previous.question, { exact: true }),
	).toBeInViewport();
	await back.click();
	await expect(current.locator(".answer-prose")).toBeInViewport();
	stage = 4;
	await expect(page.getByRole("table")).toBeInViewport();
	finish();
	await expect(
		page.getByRole("button", { name: "Send message", exact: true }),
	).toBeEnabled();
	await expect(box).toHaveValue(draft);
	await expect(page.locator(".live-state")).toHaveCount(0);
	await expect(current.locator(".work-log")).toHaveJSProperty("open", true);
	await current.getByRole("button", { name: "Focus", exact: true }).click();
	const reader = page.getByRole("dialog", { name: "Read reply" });
	await expect(reader.getByRole("table")).toBeVisible();
	const owner = reader.getByRole("cell", { name: "Engineering" });
	const lineCount = await owner.evaluate((el) => {
		const range = document.createRange();
		range.selectNodeContents(el);
		return range.getClientRects().length;
	});
	expect(lineCount).toBe(1);
	await page.screenshot({
		path: info.outputPath("chat-focus.png"),
		animations: "disabled",
	});
	await reader.getByRole("button", { name: "Larger text" }).click();
	await expect(reader.locator(".answer-prose")).toHaveCSS(
		"font-size",
		"20.48px",
	);
	await page.keyboard.press("Escape");
	await expect(reader).toBeHidden();
	await expect(box).toHaveValue(draft);
	expect(posts).toBe(1);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
});

test("automatic research survives a tab return with live progress and rendered citations", async ({
	page,
}) => {
	await ready(page, [first]);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["desk"], agentsEnabled: true } }),
	);
	await page.route("**/integrations/chat-discovery", (r) =>
		r.fulfill({ json: { kind: "research", targets: [] } }),
	);
	const question = "Find public sources on solar research";
	let delivered = 0,
		finish = false;
	await page.route("**/conversations/*/turns", (r) => {
		expect(r.request().postDataJSON().assistance).toBe("research");
		delivered++;
		return r.fulfill({ status: 204 });
	});
	const turn = {
		id: "one",
		question,
		route: "desk",
		assistance: "research",
		progress: "Public search\nPlanning in parallel",
		state: "running",
		answer: "",
	};
	await page.route("**/conversations/*", (r) =>
		r.fulfill({ json: { revision: 1, turns: [turn] } }),
	);
	await page.route("**/conversations/*/events?*", (r) => {
		const after = Number(new URL(r.request().url()).searchParams.get("after"));
		const seq = after ? 2 : 1;
		const event = {
			...turn,
			seq,
			turnId: turn.id,
			kind: after ? "completed" : "started",
			body: after ? "See [paper](https://example.org)." : question,
		};
		return r.fulfill({
			contentType: "text/event-stream",
			body:
				after && (!finish || after > 1)
					? "retry: 1500\n\n"
					: "id: " +
						seq +
						"\nevent: turn.v1\ndata: " +
						JSON.stringify(event) +
						"\n\n",
		});
	});
	await page.goto("/workbench/");
	await page.getByLabel("Model route").selectOption("desk");
	await page.locator("#chat-message").fill(question);
	await page.locator("#chat-message").press("Enter");
	await expect(page.locator(".work-log summary")).toHaveText(
		"Planning in parallel",
	);
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange")),
	);
	finish = true;
	await expect(page.getByRole("link", { name: "paper" })).toBeVisible();
	expect(delivered).toBe(1);
});
test("offline launch exposes only a public recovery page", async ({
	page,
	context,
}) => {
	await ready(page);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["local"] } }),
	);
	await page.goto("/workbench/");
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toBeVisible();
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await page.reload();
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
	expect(await page.evaluate(() => caches.keys())).toEqual([]);
	await context.setOffline(true);
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "Workbench offline" }),
	).toBeVisible();
	await expect(page.getByText("Alex")).toHaveCount(0);
	await context.setOffline(false);
	await page.getByRole("link", { name: "Try again" }).click();
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toBeVisible();
});

test("dictation requires an installed local language and never submits the draft", async ({
	page,
}) => {
	await ready(page, [first]);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: ["test"] } }),
	);
	await page.addInitScript(() => {
		let attempts = 0;
		class LocalSpeech {
			processLocally = false;
			onresult?: (event: object) => void;
			onend?: () => void;
			static async available(options: { processLocally: boolean }) {
				if (!options.processLocally) throw Error("Local-only required");
				return ++attempts === 1 ? "downloadable" : "available";
			}
			start() {
				if (!this.processLocally) throw Error("Unexpected remote recognizer");
				setTimeout(() => {
					this.onresult?.({
						results: [[{ transcript: "Synthetic spoken draft" }]],
					});
					this.onend?.();
				}, 10);
			}
			abort() {
				this.onend?.();
			}
		}
		Object.defineProperty(window, "SpeechRecognition", {
			value: LocalSpeech,
			configurable: true,
		});
	});
	await page.goto("/workbench/");
	const dictate = page.getByRole("button", { name: "Dictate", exact: true });
	await dictate.click();
	await expect(
		page.getByText("On-device speech is unavailable for this language."),
	).toBeVisible();
	await dictate.click();
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toHaveValue("Synthetic spoken draft");
	await page.getByRole("button", { name: "Send message", exact: true }).click();
	await expect(page.getByLabel("Model route")).toBeFocused();
	await expect(
		page.getByRole("textbox", { name: "Message", exact: true }),
	).toHaveValue("Synthetic spoken draft");
});

test("a new approval in a background tab produces a private notification", async ({
	page,
	context,
}) => {
	await ready(page, [first]);
	await context.grantPermissions(["notifications"]);
	await page.route("**/conversations", (r) =>
		r.fulfill({ json: { threads: [], routes: [], agentsEnabled: true } }),
	);
	let waiting = false;
	await page.route("**/agents", (r) =>
		r.fulfill({
			json: {
				agents: [],
				routes: [],
				available: true,
				provider: "test",
				connection: { active: true },
				runs: waiting
					? [
							{
								id: "00000000-0000-4000-8000-000000000007",
								version: 1,
								goal: "Private title",
								state: "waiting",
								steps: 1,
								title: "Private title",
								resource: "personal",
								digest: "synthetic",
								outcome: "",
								receipt: null,
							},
						]
					: [],
			},
		}),
	);
	await page.goto("/workbench/");
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page
		.getByRole("button", { name: "Enable background-tab updates" })
		.click();
	await expect(
		page.getByRole("button", { name: "Mute background-tab updates" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Workbench", exact: true }).click();
	await page
		.getByRole("button", { name: "Agents and runs", exact: true })
		.click();
	await expect(page.getByRole("region", { name: "Needs you" })).toContainText(
		"No decisions waiting",
	);
	await page.evaluate(() =>
		Object.defineProperty(document, "hidden", {
			get: () => true,
			configurable: true,
		}),
	);
	waiting = true;
	await expect
		.poll(
			() =>
				page.evaluate(async () => {
					const worker = await navigator.serviceWorker.ready;
					const alerts = await worker.getNotifications({ tag: "zincc-turn" });
					return alerts.map((n) => n.title + " " + n.body);
				}),
			{ timeout: 10000 },
		)
		.toEqual(["Zincc A run needs your review."]);
	await page.evaluate(async () => {
		const worker = await navigator.serviceWorker.ready;
		for (const n of await worker.getNotifications()) n.close();
	});
});

test("dashboard questions use each tab's saved revision and drop a pending result on workspace switch", async ({
	page,
	context,
}) => {
	const other = await context.newPage();
	const doc = "00000000-0000-4000-8000-000000000011";
	let release = () => {};
	const delayed = new Promise<void>((resolve) => {
		release = resolve;
	});
	let started = () => {};
	const requested = new Promise<void>((resolve) => {
		started = resolve;
	});
	async function open(tab: Page, board: string, total: string) {
		await ready(tab);
		const base = "**/api/workspaces/" + first.workspaceId;
		await tab.route(base + "/conversations", (r) =>
			r.fulfill({
				json: { threads: [], routes: ["desk"], knowledgeEnabled: true },
			}),
		);
		await tab.route(base + "/knowledge", (r) =>
			r.fulfill({
				json: [
					{
						id: doc,
						name: "Synthetic.pdf",
						state: "ready",
						pages: 1,
						detail: "",
						missingPages: [],
						scannedPages: [],
					},
				],
			}),
		);
		const root = base + "/knowledge/" + doc;
		const dashboard = {
			id: board,
			dataset: 1,
			name: "Totals",
			measure: 1,
			category: 0,
			unit: "USD",
			selected: "North",
			revision: 3,
		};
		await tab.route(root + "/datasets", (r) =>
			r.fulfill({
				json: [
					{
						ordinal: 1,
						page: 1,
						data: {
							rows: [
								["Region", "Value"],
								["North", total],
							],
							cells: [[], []],
						},
					},
				],
			}),
		);
		await tab.route(root + "/dashboards", (r) =>
			r.fulfill({ json: [dashboard] }),
		);
		await tab.route(root + "/dashboards/" + board, (r) =>
			r.fulfill({
				json: {
					dashboard,
					page: 1,
					headers: ["Region", "Value"],
					rows: [],
					groups: [],
					total,
					missing: 0,
					error: "",
				},
			}),
		);
		await tab.route(root + "/dashboards/" + board + "/ask", async (r) => {
			const body = r.request().postDataJSON();
			expect(body.revision).toBe(3);
			expect(body.route).toBe("desk");
			expect(r.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
			if (body.question === "stale") return r.fulfill({ status: 409 });
			if (body.question === "pending") {
				started();
				await delayed;
			}
			return r.fulfill({
				json: {
					intent: "summary",
					route: "desk",
					summary: {
						total,
						unit: "USD",
						selected: "North",
						rows: 1,
						missing: 0,
						page: 1,
						revision: 3,
					},
				},
			});
		});
		await tab.goto("/workbench/");
		await tab
			.getByRole("button", { name: "Documents & dashboards", exact: true })
			.click();
		await tab
			.getByRole("combobox", { name: "Private document", exact: true })
			.selectOption(doc);
		await tab
			.getByRole("combobox", { name: "Dashboard", exact: true })
			.selectOption(board);
		await expect(
			tab.getByText("Total " + total + " USD", { exact: true }),
		).toBeVisible();
		await tab.getByLabel("Find source rows").fill("North");
		const rank = tab.getByRole("button", { name: "Rank by magnitude" });
		await rank.click();
		await expect(rank).toHaveAttribute("aria-pressed", "true");
		await expect(
			tab.getByText("Total " + total + " USD", { exact: true }),
		).toBeVisible();
		await tab.getByRole("button", { name: "Ask about this dashboard" }).click();
		await tab
			.getByLabel("Ask about the saved figures")
			.fill("Where does the total come from?");
		await tab
			.getByRole("button", { name: "Ask dashboard", exact: true })
			.click();
		await expect(
			tab.getByRole("heading", { name: total + " USD" }),
		).toBeVisible();
		await expect(tab.getByLabel("Dashboard chat")).toContainText("page 1");
	}
	await open(page, "00000000-0000-4000-8000-000000000012", "17.00");
	await open(other, "00000000-0000-4000-8000-000000000013", "24.50");
	const rechecked = page.waitForResponse((r) =>
		new URL(r.url()).pathname.endsWith("/dashboards"),
	);
	await page.evaluate(() =>
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", { persisted: true }),
		),
	);
	await rechecked;
	await expect(page.getByLabel("Dashboard chat")).toBeVisible();
	await expect(page.getByRole("heading", { name: "17.00 USD" })).toHaveCount(0);
	await other.getByLabel("Ask about the saved figures").fill("stale");
	await other
		.getByRole("button", { name: "Ask dashboard", exact: true })
		.click();
	await expect(other.getByRole("alert")).toContainText(
		"changed or access ended",
	);
	await expect(other.getByRole("heading", { name: "24.50 USD" })).toHaveCount(
		0,
	);
	await page.getByLabel("Ask about the saved figures").fill("pending");
	await page
		.getByRole("button", { name: "Ask dashboard", exact: true })
		.click();
	await requested;
	await page.getByLabel("Switch workspace").selectOption(second.workspaceId);
	await expect(page.getByLabel("Dashboard chat")).toHaveCount(0);
	release();
	await expect(page.getByRole("heading", { name: "17.00 USD" })).toHaveCount(0);
});
