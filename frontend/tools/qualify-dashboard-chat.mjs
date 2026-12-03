import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const {
	ZINCC_TEST_USERNAME: user,
	ZINCC_TEST_PASSWORD: password,
	ZINCC_TEST_PLANNER_ROUTE: route,
} = process.env;
assert.ok(
	user && password && route,
	"Configure the local qualification user and a test model route.",
);
const browser = await chromium.launch({ channel: "msedge" });
try {
	const page = await browser.newPage({ baseURL: "http://127.0.0.1:8080" });
	await page.goto("/workbench/");
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(user);
	await page.locator("#password").fill(password);
	await page.locator("#kc-login").click();
	await page
		.getByRole("button", { name: "Documents & dashboards", exact: true })
		.click();
	await page
		.getByRole("combobox", { name: "Private document", exact: true })
		.selectOption({ label: "p4-invoices.pdf · ready" });
	await page
		.getByRole("combobox", { name: "Dashboard", exact: true })
		.selectOption({ label: "Invoice totals" });
	const report = page.getByRole("region", { name: "Dashboard results" });
	await report.getByText("Total 17.00 USD", { exact: true }).waitFor();
	await report
		.getByRole("button", { name: "Ask about this dashboard" })
		.click();
	const chat = page.getByRole("region", { name: "Dashboard chat" });
	const rechecked = page.waitForResponse((r) =>
		new URL(r.url()).pathname.endsWith("/dashboards"),
	);
	await page.evaluate(() =>
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", { persisted: true }),
		),
	);
	assert.equal((await rechecked).status(), 200);
	await chat.getByLabel("Model route").selectOption(route);
	for (const [question, expectedIntent] of [
		["How much do the included invoices add up to and on which page?", "summary"],
		["Which source page backs this saved figure?", "source"],
		["What amount am I looking at after filtering?", "summary"],
	]) {
		await chat.getByLabel("Ask about the saved figures").fill(question);
		const received = page.waitForResponse(
			(r) => new URL(r.url()).pathname.endsWith("/ask"),
			{ timeout: 120000 },
		);
		await chat
			.getByRole("button", { name: "Ask dashboard", exact: true })
			.click();
		const response = await received;
		assert.equal(
			response.status(),
			200,
			"Dashboard request returned HTTP " + response.status(),
		);
		const result = await response.json();
		assert.equal(result.intent, expectedIntent);
		assert.equal(result.summary.total, "17.00");
		assert.equal(result.summary.unit, "USD");
		assert.equal(result.summary.page, 1);
		await chat
			.getByRole("heading", {
				name: result.intent === "source" ? "Page 1" : "17.00 USD",
				exact: true,
			})
			.waitFor();
		console.log(
			"Verified " + expectedIntent + " for the saved synthetic invoice, 17.00 USD on page 1.",
		);
	}
} finally {
	await browser.close();
}
