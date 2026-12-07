import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "msedge" });
const tag = randomUUID().slice(0, 8);
const samples = {
	refund: { ticket: "fixture ticket", amount: "1.23" },
	sales: {
		criteria: "Size\nRegion",
		matched: "Size",
		message: "Synthetic outreach draft",
	},
	recruiting: {
		criterion: "SQL",
		evidence: "Completed the SQL exercise",
		date: "2027-05-14",
		contact: "Test interviewer",
	},
	support: {
		recipient: "qa@example.invalid",
		evidence: "Synthetic log entry",
		message: "A correction is ready.",
	},
	expenses: { currency: "USD", net: "12.25", tax: "4.75", statement: "17.00" },
	returns: {
		action: "Request return",
		date: "2027-04-01",
		message: "Request a synthetic return label.",
	},
	booking: {
		itinerary: "Workshop seat",
		currency: "USD",
		quote: "15.50",
		budget: "16.00",
		terms: "Cancelable",
	},
	permits: {
		inspection: "Building",
		date: "2027-05-11",
		authority: "Synthetic applicant",
	},
	home: {
		task: "Inspect boiler",
		contact: "Test household",
		date: "2027-05-11",
	},
	paper: {
		symbol: "TEST",
		side: "Buy",
		quantity: "3",
		limit: "10.00",
		observed: "9.99",
	},
};
try {
	const page = await browser.newPage({ baseURL: "http://127.0.0.1:8080" });
	await page.goto("/workbench/");
	await page.getByRole("link", { name: "Sign in", exact: true }).click();
	assert.equal(new URL(page.url()).origin, "http://127.0.0.1:18081");
	await page.locator("#username").fill(process.env.ZINCC_TEST_USERNAME);
	await page.locator("#password").fill(process.env.ZINCC_TEST_PASSWORD);
	await page.locator("#kc-login").click();
	await page
		.getByRole("button", { name: "Workflow packs", exact: true })
		.click();
	const chooser = page.getByRole("combobox", {
		name: "Workflow pack",
		exact: true,
	});
	for (const [id, fields] of Object.entries(samples)) {
		if (!(await chooser.count()))
			await page.locator(`button[data-workflow="${id}"]`).click();
		await chooser.selectOption(id);
		const form = page.locator("form").filter({
			has: page.getByRole("button", { name: "Prepare for review" }),
		});
		const reference =
			id === "refund"
				? "ch_" + tag
				: id === "permits" && process.env.ZINCC_TEST_PUBLIC_FILING
					? "201806293452"
					: "qa-" + tag + "-" + id;
		await form.locator('[name="reference"]').fill(reference);
		await form
			.locator('[name="source"]')
			.fill("https://example.org/synthetic-source");
		for (const [key, value] of Object.entries(fields)) {
			const field = form.locator('[name="' + key + '"]');
			if (key === "action" || key === "side") await field.selectOption(value);
			else await field.fill(value);
		}
		if (id === "expenses" && process.env.ZINCC_TEST_RECEIPT_DASHBOARD) {
			await form
				.getByLabel("Import saved receipt dashboard")
				.selectOption({ label: process.env.ZINCC_TEST_RECEIPT_DASHBOARD });
			await form.getByText(/Receipt total 17.00 USD/).waitFor();
			await form.locator('[name="net"]').fill("12.25");
			await form.locator('[name="tax"]').fill("4.75");
		}
		await form.getByRole("button", { name: "Prepare for review" }).click();
		const item = page
			.locator("details")
			.filter({ has: page.locator("summary").filter({ hasText: reference }) });
		await item.waitFor();
		const record = item.getByRole("button", { name: "Record in Zincc" });
		if (await record.count()) await record.click();
		const download = item.getByRole("link", { name: "Download handoff" });
		const r = await page.request.get(await download.getAttribute("href"));
		assert.equal(r.status(), 200);
		const body = await r.text();
		if (id === "expenses") assert.match(body, /12\.25,|12\.25"/);
		if (id === "home") assert.match(body, /BEGIN:VEVENT/);
		if (id === "paper") assert.match(body, /29\.97 USD/);
		if (id === "permits" && process.env.ZINCC_TEST_PUBLIC_FILING) {
			await item
				.getByRole("button", { name: "Check filing with San Francisco" })
				.click();
			await item.getByRole("link", { name: /Filed 2018-06-29/ }).waitFor();
			console.log("San Francisco independently confirmed the public filing");
		}
		console.log(id + " recorded and exported");
	}
	await chooser.selectOption("booking");
	const offers = page.getByRole("region", { name: "Workspace offers" });
	await offers.getByText("Publish a workspace offer").click();
	const itinerary = "Synthetic slot " + tag;
	await offers.getByLabel("Slot or itinerary").fill(itinerary);
	await offers.getByLabel("Offer currency").fill("USD");
	await offers.getByLabel("Offer price").fill("15.50");
	const expires = new Date(Date.now() + 86400000);
	expires.setMinutes(expires.getMinutes() - expires.getTimezoneOffset());
	await offers
		.getByLabel("Offer expires (local time)")
		.fill(expires.toISOString().slice(0, 16));
	await offers
		.getByRole("button", { name: "Publish offer to workspace" })
		.click();
	await offers
		.locator("p")
		.filter({ hasText: itinerary })
		.getByRole("button", { name: "Use offer" })
		.click();
	await page.getByLabel("Maximum authorized amount").fill("16");
	const ref = await page.locator('input[name="reference"]').inputValue();
	await page.getByRole("button", { name: "Prepare for review" }).click();
	const reservation = page
		.locator("details")
		.filter({ has: page.locator("summary").filter({ hasText: ref }) });
	await reservation.getByRole("button", { name: "Record in Zincc" }).click();
	await reservation
		.getByRole("button", { name: "Reserve one workspace slot" })
		.click();
	await reservation
		.getByRole("button", { name: "Cancel workspace reservation" })
		.click();
	await reservation.getByText(/Reservation cancelled/).waitFor();
	console.log("Workspace slot reserved and cancelled");
	if (process.env.ZINCC_TEST_PLANNER_ROUTE) {
		await chooser.selectOption("home");
		await page.getByText("Draft fields from a brief", { exact: true }).click();
		await page
			.getByLabel("Brief sent to the selected model")
			.fill(
				"The maintenance task is Inspect boiler. The responsible person is Test household. The reminder date is 2027-05-11.",
			);
		await page
			.getByRole("combobox", { name: /Model route/ })
			.filter({ visible: true })
			.selectOption(process.env.ZINCC_TEST_PLANNER_ROUTE);
		const response = page.waitForResponse(
			(r) => new URL(r.url()).pathname.endsWith("/workflows/interpret"),
			{ timeout: 90000 },
		);
		await page.getByRole("button", { name: "Extract draft fields" }).click();
		const interpreted = await response;
		assert.equal(
			interpreted.status(),
			200,
			"Model draft endpoint returned HTTP " + interpreted.status(),
		);
		assert.equal(
			(await interpreted.json()).date,
			"2027-05-11",
			"Model draft omitted the supplied date",
		);
		await page
			.getByText(/Filled [1-9][0-9]* fields? from your brief/)
			.waitFor({ timeout: 90000 });
		assert.equal(
			await page.getByLabel("Reminder date", { exact: true }).inputValue(),
			"2027-05-11",
		);
		console.log("Live model extracted the date without dispatch");
	}
} finally {
	await browser.close();
}
