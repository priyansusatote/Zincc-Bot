import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { chromium } from "@playwright/test";

const app = "http://127.0.0.1:8080/workbench/";
const extension = fileURLToPath(
	new URL("../../clients/browser", import.meta.url),
);
const mode = process.argv[2];
if (!["install", "extension", "runner", "paint"].includes(mode))
	throw Error("Choose install, extension, runner or paint.");
const context = await chromium.launchPersistentContext("", {
	channel: mode === "extension" ? "chromium" : "msedge",
	headless: mode !== "install",
	timeout: 15000,
	args:
		mode === "extension"
			? ["--enable-unsafe-extension-debugging", "--enable-extensions"]
			: [],
	ignoreDefaultArgs: mode === "extension" ? ["--disable-extensions"] : [],
});
context.setDefaultTimeout(12000);
const page = context.pages()[0];
const cdp = await context.newCDPSession(page);
const browserSession = await context.browser().newBrowserCDPSession();
// Playwright does not project action popups or every installed-app window as a Page.
async function evaluateTarget(targetId, expression) {
	const { sessionId } = await browserSession.send("Target.attachToTarget", {
		targetId,
		flatten: false,
	});
	let listener, timer;
	try {
		const reply = new Promise((resolve, reject) => {
			listener = (e) => {
				if (e.sessionId !== sessionId) return;
				const message = JSON.parse(e.message);
				if (message.id !== 1) return;
				if (message.error || message.result.exceptionDetails)
					reject(
						Error(
							message.error?.message ??
								message.result.exceptionDetails?.text ??
								"Target evaluation failed",
						),
					);
				else resolve(message.result.result.value);
			};
			browserSession.on("Target.receivedMessageFromTarget", listener);
			timer = setTimeout(
				() => reject(Error("Target evaluation timed out")),
				5000,
			);
		});
		const send = browserSession.send("Target.sendMessageToTarget", {
			sessionId,
			message: JSON.stringify({
				id: 1,
				method: "Runtime.evaluate",
				params: { expression, returnByValue: true, awaitPromise: true },
			}),
		});
		const [value] = await Promise.all([reply, send]);
		return value;
	} finally {
		clearTimeout(timer);
		browserSession.off("Target.receivedMessageFromTarget", listener);
		await browserSession
			.send("Target.detachFromTarget", { sessionId })
			.catch(() => {});
	}
}
async function waitFor(check) {
	for (let i = 0; i < 60; i++) {
		const result = await check();
		if (result) return result;
		await new Promise((r) => setTimeout(r, 150));
	}
	throw Error("Expected client state did not appear");
}
async function login() {
	await page.goto(app);
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(process.env.ZINCC_TEST_USERNAME);
	await page.locator("#password").fill(process.env.ZINCC_TEST_PASSWORD);
	await page.locator("#kc-login").click();
	await page.getByRole("navigation", { name: "Workspace tools" }).waitFor();
}
try {
	await login();
	if (mode === "install") {
		const manifest = await cdp.send("Page.getAppManifest");
		assert.equal(manifest.errors.length, 0);
		assert.equal(JSON.parse(manifest.data).id, "/workbench/");
		await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
		await cdp.send("PWA.install", { manifestId: app });
		try {
			const state = await cdp.send("PWA.getOsAppState", { manifestId: app });
			assert.equal(typeof state.badgeCount, "number");
			await cdp.send("PWA.changeAppUserSettings", {
				manifestId: app,
				displayMode: "standalone",
			});
			await browserSession.send("PWA.launch", { manifestId: app });
			const ready = () =>
				matchMedia("(display-mode: standalone)").matches &&
				!!document.querySelector('nav[aria-label="Workspace tools"]');
			await waitFor(async () => {
				const { targetInfos } = await browserSession.send("Target.getTargets", {
					filter: [{ type: "page" }],
				});
				for (const t of targetInfos.filter((t) => t.url === app)) {
					if (
						await evaluateTarget(
							t.targetId,
							"(" + ready.toString() + ")()",
						).catch(() => false)
					)
						return true;
				}
				return false;
			});
			console.log(
				"Windows installed, launched standalone, reused authenticated session.",
			);
		} finally {
			await cdp.send("PWA.uninstall", { manifestId: app });
		}
	} else if (mode === "extension") {
		const { id } = await browserSession.send("Extensions.loadUnpacked", {
			path: extension,
		});
		assert.equal(id, "hofkmboleelalimapolmpppkjlifdgjd");
		const source = await context.newPage();
		await source.route("https://synthetic.example/**", (r) =>
			r.fulfill({
				contentType: "text/html",
				body: "<p>Synthetic selection</p>",
			}),
		);
		await source.goto("https://synthetic.example/?private=test");
		await source.evaluate(() => {
			const r = document.createRange();
			r.selectNodeContents(document.querySelector("p"));
			getSelection().removeAllRanges();
			getSelection().addRange(r);
		});
		const tab = await context.newCDPSession(source);
		const tree = await tab.send("Target.getTargets", {
			filter: [{ type: "tab" }],
		});
		const targetInfo = tree.targetInfos.find((t) => t.url === source.url());
		if (!targetInfo) throw Error("Synthetic browser tab unavailable");

		await browserSession.send("Extensions.triggerAction", {
			id,
			targetId: targetInfo.targetId,
		});
		const popup = await waitFor(async () =>
			(
				await browserSession.send("Target.getTargets", { filter: [{}] })
			).targetInfos.find(
				(t) =>
					t.url === "chrome-extension://" + id + "/review.html" &&
					t.type !== "tab",
			),
		);
		await waitFor(() =>
			evaluateTarget(
				popup.targetId,
				'document.querySelector("#preview")?.textContent === "Synthetic selection"',
			),
		);
		const review = context.waitForEvent("page");
		await evaluateTarget(
			popup.targetId,
			'document.querySelector("button").click();true',
		);
		const destination = await review;
		await destination.getByRole("button", { name: "Import selection" }).click();
		const draft = await destination
			.getByRole("textbox", { name: "Message", exact: true })
			.inputValue();
		assert.equal(
			draft,
			"Selected text from synthetic.example\n\nSynthetic selection",
		);
		console.log(
			"Real extension selection reached an unsent authenticated draft.",
		);
	} else {
		await page
			.getByRole("button", { name: "Customer runners", exact: true })
			.click();
		const area = page.getByRole("region", { name: "Customer runners" });
		await area.getByRole("button", { name: "Create pairing code" }).click();
		const code = (
			await area
				.locator("p")
				.filter({ hasText: "Paste into the local runner" })
				.locator("code")
				.textContent()
		).trim();
		const id = code.split(".")[2];
		const folder =
			mode === "paint"
				? process.env.ZINCC_TEST_PAINT_DIR
				: await mkdtemp(join(tmpdir(), "zincc-p13-count-"));
		const runner = spawn(
			process.execPath,
			[
				fileURLToPath(new URL("../runner/local.mjs", import.meta.url)),
				mode === "paint" ? "--paint" : "--folder",
				folder,
			],
			{ stdio: ["pipe", "pipe", "pipe"] },
		);
		runner.stdin.on("error", () => {});
		runner.stdout.on("data", (chunk) => {
			const match = /Verified ([^\r\n]+)/.exec(chunk);
			if (match) console.log("Verified output", match[1]);
		});
		runner.stderr.on("data", (chunk) => {
			console.error(chunk.toString().trim());
		});
		runner.stdin.write(code + "\n");
		const device = area.locator("p").filter({
			has: page.getByText("Runner " + id.slice(0, 8), { exact: true }),
		});
		try {
			await device
				.getByRole("button", {
					name: mode === "paint" ? "Draw a car in Paint" : "Count files",
				})
				.click();
			const receipt = area.locator("p").filter({
				hasText:
					"Runner " +
					id.slice(0, 8) +
					" · " +
					(mode === "paint" ? "Paint drawing" : "File count"),
			});
			await receipt
				.filter({ hasText: /complete|failed|expired|cancelled/ })
				.waitFor({ timeout: 60000 });
			assert.match(
				await receipt.textContent(),
				mode === "paint" ? /Saved image verified locally/ : /0 files/,
			);
			await device.getByRole("button", { name: "Pause", exact: true }).click();
			await device
				.getByRole("button", { name: "Resume", exact: true })
				.waitFor();
			console.log("Paired, dispatched, observed verified receipt, paused.");
		} finally {
			try {
				await device.getByRole("button", { name: "Revoke runner" }).click();
				await device.filter({ hasText: "revoked" }).waitFor();
			} finally {
				runner.stdin.end("quit\n");
			}
		}
	}
} finally {
	await context.close();
}
