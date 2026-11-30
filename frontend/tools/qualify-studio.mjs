import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { Input, BufferSource, WEBM } from "mediabunny";

const {
	ZINCC_TEST_USERNAME: username,
	ZINCC_TEST_PASSWORD: password,
	ZINCC_TEST_PLANNER_ROUTE: route,
} = process.env;
assert.ok(username && password, "Provide local test account variables.");
const dir = path.resolve(
	import.meta.dirname,
	"../../target/studio-qualification",
);
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
	channel: process.env.ZINCC_BROWSER_CHANNEL || "msedge",
});
try {
	const context = await browser.newContext({
		baseURL: "http://127.0.0.1:8080",
	});
	const page = await context.newPage();
	page.setDefaultTimeout(90000);
	await page.goto("/workbench/");
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(username);
	await page.locator("#password").fill(password);
	await page.locator("#kc-login").click();
	await page
		.getByRole("navigation", { name: "Workspace tools" })
		.getByRole("button", { name: "Creative Studio" })
		.click();
	const studio = page.locator("section.creative-studio");
	await studio.getByRole("button", { name: "Open sample design" }).click();
	await studio
		.getByLabel("Title", { exact: true })
		.fill("Studio qualification");
	await studio.getByText("Brand and artwork", { exact: true }).click();
	await studio.getByLabel("Duration (seconds)").fill("2");
	await studio.getByRole("button", { name: "Save revision" }).click();
	await studio.getByText("Saved revision 1.").waitFor();
	await studio
		.getByLabel("Title", { exact: true })
		.fill("Studio qualification corrected");
	await studio.getByRole("button", { name: "Save revision" }).click();
	await studio.getByText("Saved revision 2.").waitFor();
	await studio.getByRole("button", { name: "Approve creative brief" }).click();
	await studio.getByRole("button", { name: "Brief approved" }).waitFor();
	const previewLink = await studio
		.getByRole("link", { name: "Preview private document and storyboard" })
		.getAttribute("href");
	const preview = await page.context().newPage();
	await preview.goto(new URL(previewLink, page.url()).href);
	await preview.getByRole("radio", { name: "Closing", exact: true }).check();
	assert.equal(await preview.locator(".shot.closing").isVisible(), true);
	await preview.close();
	async function file(button, name) {
		const pending = page.waitForEvent("download");
		await studio.getByRole("button", { name: button, exact: true }).click();
		const download = await pending;
		await download.saveAs(path.join(dir, name));
		return readFile(path.join(dir, name));
	}
	await file("Word document", "brief.docx");
	await file("Editable presentation", "deck.odp");
	await file("Document HTML", "brief.html");
	const social = studio.getByLabel("Preview format");
	await social.selectOption("Social");
	const png = await file("PNG image", "social.png");
	assert.equal(png.readUInt32BE(16), 1080);
	assert.equal(png.readUInt32BE(20), 1080);
	const graphic = await file("Editable SVG", "graphic.svg");
	assert.ok(graphic.toString().includes("qualification"));
	await social.selectOption("Scene");
	await studio.getByLabel("Include synthesized tone in WebM").check();
	const video = await file("Scene WebM", "scene.webm");
	assert.equal(video.readUInt32BE(), 0x1a45dfa3);
	const inspected = new Input({
		source: new BufferSource(video),
		formats: [WEBM],
	});
	try {
		const track = await inspected.getPrimaryVideoTrack();
		assert.ok(track);
		assert.equal((await track.computePacketStats()).packetCount, 30);
		assert.ok(Math.abs((await inspected.computeDuration()) - 2) < 0.05);
	} finally {
		inspected.dispose();
	}
	const media = await page.evaluate(async (encoded) => {
		const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
		const blob = new Blob([data], { type: "video/webm" });
		const video = document.createElement("video");
		video.muted = true;
		video.src = URL.createObjectURL(blob);
		try {
			const finish = new Promise((resolve, reject) => {
				video.onended = resolve;
				video.onerror = () => reject(Error("Video decode failed"));
			});
			await video.play();
			await finish;
			return {
				width: video.videoWidth,
				height: video.videoHeight,
				seconds: video.currentTime,
				decoded: video.getVideoPlaybackQuality().totalVideoFrames,
			};
		} finally {
			URL.revokeObjectURL(video.src);
		}
	}, video.toString("base64"));
	assert.equal(media.width, 960);
	assert.equal(media.height, 540);
	assert.ok(media.seconds > 1.6 && media.seconds < 2.6);
	assert.ok(media.decoded > 10);
	console.log("WebM playback", media);
	assert.ok(video.includes(Buffer.from("A_OPUS")));
	assert.match(
		(await file("Scene captions", "scene.vtt")).toString(),
		/00:00:02.000/,
	);
	const animation = await file("Background animated PNG", "scene.apng");
	assert.ok(animation.includes(Buffer.from("acTL")));
	const again = await file("Background animated PNG", "cached.apng");
	assert.deepEqual(again, animation);
	await file("Animated HTML", "scene.html");
	await file("Project JSON", "project.json");
	await studio.getByRole("button", { name: "Check scene frames" }).click();
	await studio.getByText(/Contrast and motion checks passed/).waitFor();
	await studio.getByLabel("Explore as a 3D block scene").check();
	const capability = studio.getByText(
		/ms\/frame \(browser measurement\)|WebGL 2 unavailable here|could not initialize this render profile/,
	);
	await capability.waitFor();
	console.log(await capability.textContent());
	const world = studio.locator("canvas").first();
	if ((await capability.textContent()).includes("ms/frame")) {
		await studio.getByLabel("3D quality").selectOption("low");
		await studio.getByText(/480 × 270/).waitFor();
		const canLose = await world.evaluate((el) => {
			const ext = el.getContext("webgl2")?.getExtension("WEBGL_lose_context");
			if (!ext) return false;
			ext.loseContext();
			setTimeout(() => ext.restoreContext(), 350);
			return true;
		});
		if (canLose) {
			await studio.getByText(/Graphics context lost/).waitFor();
			await studio.getByText(/480 × 270/).waitFor();
			console.log("Recovered the WebGL preview after context loss.");
		}
	}
	await studio.getByLabel("Revision", { exact: true }).selectOption("1");
	await studio.getByRole("button", { name: "Restore as new revision" }).click();
	await studio.getByText("Saved revision 3.").waitFor();
	await studio
		.getByLabel("Import scene or project")
		.setInputFiles(path.join(dir, "scene.html"));
	await studio.getByText("Imported as a new private draft.").waitFor();
	page.on("dialog", (dialog) => dialog.accept());
	await studio.getByLabel("Import scene or project").setInputFiles({
		name: "unsupported.html",
		mimeType: "text/html",
		buffer: Buffer.from(
			"<html><script>window.unexpectedSceneExecution=true</script></html>",
		),
	});
	await studio.getByText(/Unsupported import/).waitFor();
	assert.equal(
		await page.evaluate(() => window.unexpectedSceneExecution),
		undefined,
	);
	if (route) {
		await studio.getByLabel("Feedback target").selectOption("title");
		await studio.getByLabel("Design model").selectOption(route);
		await studio
			.getByLabel("Creative brief")
			.fill(
				"Design a short moving illustration of an orange sun rising over a blue lake. Title it Morning study.",
			);
		const response = page.waitForResponse((r) =>
			r.url().endsWith("/studio/generate"),
		);
		await studio.getByRole("button", { name: "Generate design" }).click();
		const res = await response;
		assert.match(res.request().postDataJSON().prompt, /"target":"title"/);
		if (res.status() !== 200) {
			const failure = await res.json().catch(() => ({}));
			throw Error(
				"Live design request " +
					res.status() +
					": " +
					(failure.detail ?? "No provider diagnosis"),
			);
		}
		const design = await res.json();
		const original = res.request().postDataJSON().current;
		assert.deepEqual({ ...design.source, title: original.title }, original);
		assert.match(design.source.title, /morning study/i);
		console.log(
			"Targeted title edit preserved layers",
			design.source.layers.length,
			"model",
			design.receipt.model,
		);
		await studio.getByText("Generated draft ready for review.").waitFor();
	}
	console.log(
		"Private revisions, Office downloads, social graphic, video, captions, repeat background render, review, restore and import verified.",
	);
} finally {
	await browser.close();
}
