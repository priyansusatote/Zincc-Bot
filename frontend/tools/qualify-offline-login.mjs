import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";

const app = "http://127.0.0.1:19870";
const browser = await chromium.launch({
	channel: process.env.ZINCC_BROWSER_CHANNEL || undefined,
});
try {
	const page = await browser.newPage();
	await page.route("**/*", (route) =>
		[app, "http://127.0.0.1:19871"].includes(
			new URL(route.request().url()).origin,
		)
			? route.continue()
			: route.abort(),
	);
	await page.goto(app + "/oauth2/authorization/zincc");
	await page.locator("#username").fill("release-fixture");
	await page.locator("#password").fill(process.env.ZINCC_DRILL_PASSWORD);
	await page.locator("#kc-login").click();
	await page.waitForURL(app + "/workbench/**");
	const session = await (await page.request.get(app + "/api/session")).json();
	assert.equal(session.provisioned, true);
	const [workspace] = await (
		await page.request.get(app + "/api/workspaces")
	).json();
	assert.equal(workspace.role, "owner");
	let chat;
	if (process.env.ZINCC_DRILL_MODEL === "1") {
		const directory =
			app + "/api/workspaces/" + workspace.workspaceId + "/conversations";
		const available = await (await page.request.get(directory)).json();
		assert.deepEqual(available.routes, ["local-cpu"]);
		assert.equal(available.publicResearch, false);
		const thread = directory + "/" + randomUUID();
		const sent = await page.request.post(thread + "/turns", {
			headers: { [session.csrfHeader]: session.csrfToken },
			data: {
				turnId: randomUUID(),
				revision: 0,
				route: "local-cpu",
				question: "Name one color.",
			},
			timeout: 120_000,
		});
		assert.equal(sent.status(), 204);
		const { turns } = await (await page.request.get(thread)).json();
		assert.equal(turns[0].state, "completed", turns[0].failure);
		assert.ok(turns[0].answer.trim());
		chat = turns[0].route;
	}
	const latencies = [];
	await Promise.all(
		Array.from({ length: 10 }, async () => {
			for (let i = 0; i < 10; i++) {
				const start = performance.now();
				const reply = await page.request.get(
					app + "/api/workspaces/" + workspace.workspaceId,
				);
				assert.deepEqual(await reply.json(), workspace);
				latencies.push(performance.now() - start);
			}
		}),
	);
	latencies.sort((a, b) => a - b);
	console.log(
		JSON.stringify({
			authenticated_reads: latencies.length,
			read_p95_ms: Number(latencies[94].toFixed(2)),
			chat,
		}),
	);
} finally {
	await browser.close();
}
