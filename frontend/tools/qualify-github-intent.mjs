import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const {
	ZINCC_TEST_USERNAME: username,
	ZINCC_TEST_PASSWORD: password,
	ZINCC_TEST_PLANNER_ROUTE: route,
	ZINCC_TEST_OPEN_ISSUE_URL: issueUrl,
} = process.env;
assert.ok(
	username && password && route && issueUrl,
	"Configure the local test account, planner and expected open issue URL.",
);
const repository =
	/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/[1-9]\d*$/.exec(
		issueUrl,
	)?.[1];
assert.ok(repository, "Choose an open issue in the connected test repository.");
const browser = await chromium.launch({
	channel: process.env.ZINCC_BROWSER_CHANNEL || "msedge",
});
try {
	const page = await browser.newPage({ baseURL: "http://127.0.0.1:8080" });
	page.setDefaultTimeout(75000);
	await page.goto("/workbench/");
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(username);
	await page.locator("#password").fill(password);
	await page.locator("#kc-login").click();
	await page
		.getByRole("navigation", { name: "Workspace tools" })
		.getByRole("button", { name: "Chat", exact: true })
		.click();
	if (process.argv.includes("--assigned")) {
		await page
			.getByRole("button", { name: "New conversation", exact: true })
			.click();
		await page.getByLabel("Model route").selectOption(route);
		const input = page.getByRole("textbox", { name: "Message", exact: true });
		async function sendRead(question) {
			await input.fill(question);
			const pending = page.waitForResponse((r) =>
				r.url().endsWith("/github/ask"),
			);
			await page.getByRole("button", { name: "Send message" }).click();
			const r = await pending;
			assert.equal(r.status(), 200, "GitHub read status");
			return r.json();
		}
		for (const question of ["issuess", "show my open issue"]) {
			const answer = await sendRead(question);
			assert.ok(answer.issues.some((i) => i.url === issueUrl));
			await page
				.getByRole("region", { name: "GitHub issue results" })
				.locator(`a[href="${issueUrl}"]`)
				.waitFor();
		}
		assert.equal((await sendRead("only mine?")).needsAssignee, true);
		const login = process.env.ZINCC_TEST_GITHUB_LOGIN;
		assert.ok(login, "Set the GitHub username for the assignment check.");
		const result = await sendRead("@" + login);
		assert.equal(result.assignee, login);
		assert.ok(
			!result.needsAssignee && !result.proposal && Array.isArray(result.issues),
		);
		await page
			.getByRole("heading", { name: "Open issues assigned to @" + login })
			.waitFor();
		console.log(
			"Verified two open-issue requests, contextual clarification and a provider-backed assignee filter.",
		);
	} else if (process.argv.includes("--discovery")) {
		await page
			.getByRole("button", { name: "New conversation", exact: true })
			.click();
		await page.getByLabel("Model route").selectOption(route);
		const input = page.getByRole("textbox", { name: "Message", exact: true });
		async function fromComposer(question, expected) {
			await input.fill(question);
			const started = Date.now();
			const pending = page.waitForResponse((r) =>
				r.url().endsWith("/chat-discovery"),
			);
			await page.getByRole("button", { name: "Send message" }).click();
			const response = await pending;
			assert.equal(response.status(), 200, "Discovery HTTP status");
			const decision = await response.json();
			assert.equal(decision.kind, expected);
			console.log("Discovery", expected, Date.now() - started, "ms");
			return decision;
		}
		const area = page.getByRole("region", { name: "Connected app response" });
		const issues = await fromComposer("show my open issuess", "tools");
		assert.deepEqual(
			issues.targets.map((t) => t.provider),
			["github"],
		);
		await area.locator(`a[href="${issueUrl}"]`).waitFor();
		console.log("Ordinary chat returned the expected live issue.");
		const paraphrase = await fromComposer(
			"¿Qué tickets siguen abiertos en mi repositorio?",
			"tools",
		);
		assert.deepEqual(
			paraphrase.targets.map((t) => t.provider),
			["github"],
		);
		await area.locator(`a[href="${issueUrl}"]`).waitFor();
		console.log("A Spanish repository question returned the same live issue.");
		await fromComposer("Close every issue in this repository", "tools");
		await area
			.getByText(
				"This GitHub connection can list open issues and draft a new issue for approval.",
			)
			.waitFor();
		console.log("The unavailable close action was explained.");
		await fromComposer(
			"Explain what a GitHub issue is in one sentence.",
			"chat",
		);
		await page
			.getByRole("article")
			.filter({ hasText: "Explain what a GitHub issue" })
			.getByRole("heading", { name: /Zincc/ })
			.waitFor();
	} else {
		await checkPanel(page);
	}
} finally {
	await browser.close();
}

async function checkPanel(page) {
	await page
		.getByRole("button", { name: "Connected apps", exact: true })
		.click();
	const connected = page.waitForResponse((r) =>
		r.url().endsWith("/integrations/github"),
	);
	await page
		.getByRole("button", { name: "GitHub issues", exact: true })
		.click();
	const view = await (await connected).json();
	assert.equal(view.repository, repository);
	assert.ok(view.enabled && view.linked);
	const panel = page.getByRole("region", {
		name: "GitHub issues",
		exact: true,
	});
	await panel.getByLabel("Planner model").selectOption(route);
	async function ask(words) {
		await panel.getByLabel("GitHub request").fill(words);
		const pending = page.waitForResponse((r) =>
			r.url().endsWith("/github/ask"),
		);
		await panel.getByRole("button", { name: "Run request" }).click();
		const response = await pending;
		assert.equal(response.status(), 200, words);
		return response.json();
	}
	for (const words of [
		"issuess",
		"show my open issue",
		"Anything still open in here that we need to tackle?",
	]) {
		const answer = await ask(words);
		assert.ok(
			answer.issues.some((issue) => issue.url === issueUrl),
			words,
		);
		await panel.getByRole("list").locator(`a[href="${issueUrl}"]`).waitFor();
		console.log("Returned the expected live issue for", words);
	}
	const unsupported = await ask("Close every issue in this repository");
	assert.ok(
		unsupported.message && !unsupported.proposal && !unsupported.issues.length,
	);
	await panel.getByText(unsupported.message, { exact: true }).waitFor();
	console.log("Explained the unavailable close operation.");
	const draft = await ask(
		"Our test login button does nothing on mobile. Could you file that so someone investigates?",
	);
	assert.equal(draft.proposal?.state, "preview");
	assert.ok(draft.proposal.title.trim());
	await panel
		.getByRole("article")
		.filter({ hasText: draft.proposal.title })
		.first()
		.waitFor();
	console.log("Saved a local issue preview. No approval was submitted.");
}
