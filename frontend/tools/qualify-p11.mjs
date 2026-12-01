import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const { ZINCC_TEST_USERNAME: username, ZINCC_TEST_PASSWORD: password } =
	process.env;
assert.ok(username && password, "Configure the local qualification account.");
const browser = await chromium.launch({ channel: "msedge" });
try {
	const page = await browser.newPage({
		baseURL: "http://127.0.0.1:8080",
		reducedMotion: "reduce",
	});
	await page.goto("/workbench/");
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(username);
	await page.locator("#password").fill(password);
	await page.locator("#kc-login").click();
	await page.getByRole("navigation", { name: "Workspace tools" }).waitFor();
	await page.keyboard.press("Control+k");
	const search = page.getByRole("dialog").getByRole("textbox");
	await search.fill("studio");
	await search.press("Enter");
	const studio = page.locator("section.creative-studio");
	await studio.getByRole("button", { name: "Open sample design" }).click();
	await studio
		.getByLabel("Title", { exact: true })
		.fill("P11 workspace review");
	await studio.getByText("Unsaved edits").waitFor();
	await studio.getByRole("button", { name: "Save revision" }).click();
	await studio.getByText("Saved revision 1.", { exact: true }).waitFor();
	await studio.getByRole("button", { name: "Approve creative brief" }).click();
	await studio.getByRole("button", { name: "Brief approved" }).waitFor();
	const download = page.waitForEvent("download");
	await studio
		.getByRole("button", { name: "Editable SVG", exact: true })
		.click();
	assert.match((await download).suggestedFilename(), /-r1\.svg$/);
	console.log("Private draft saved, reviewed, and exported at revision 1.");
	await page
		.getByRole("button", { name: "Agents and runs", exact: true })
		.click();
	const activity = page.getByRole("region", { name: "Run activity" });
	await activity.getByLabel("Show activity").selectOption("review");
	await page.getByRole("region", { name: "Needs you" }).waitFor();
	assert.match(await activity.ariaSnapshot(), /Show activity/);
	console.log(
		"Signed-in review queue and accessible activity filter available.",
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole("button", { name: "Workspace menu" }).click();
	await page
		.getByRole("button", { name: "Customer runners", exact: true })
		.click();
	await page.getByRole("region", { name: "Customer runners" }).waitFor();
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	);
	console.log("Customer device view fits the mobile viewport.");
} finally {
	await browser.close();
}
