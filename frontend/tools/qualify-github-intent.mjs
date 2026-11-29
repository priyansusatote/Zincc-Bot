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
} finally {
	await browser.close();
}
