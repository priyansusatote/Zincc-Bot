import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { readFile } from "node:fs/promises";
const code = await readFile(new URL("./worker.js", import.meta.url), "utf8");
test("only the reviewing tab can collect one live grant", async () => {
	let internal,
		external,
		alarm,
		currentTime = 10,
		stored = {};
	const ticket = "00000000-0000-4000-8000-000000000001";
	const chrome = {
		runtime: {
			getURL: () => "extension://review",
			onMessage: {
				addListener: (fn) => {
					internal = fn;
				},
			},
			onMessageExternal: {
				addListener: (fn) => {
					external = fn;
				},
			},
		},
		storage: {
			session: {
				get: async () => stored,
				set: async (value) => Object.assign(stored, value),
				remove: async (key) => {
					delete stored[key];
				},
			},
		},
		tabs: {
			create: async () => ({ id: 42 }),
			update: async () => {},
			remove: async () => {},
		},
		alarms: {
			create: async () => {},
			onAlarm: {
				addListener: (fn) => {
					alarm = fn;
				},
			},
		},
	};
	runInNewContext(code, {
		chrome,
		crypto: { randomUUID: () => ticket },
		Date: { now: () => currentTime },
	});
	function dispatch(fn, msg, sender) {
		return new Promise((resolve) => {
			if (!fn(msg, sender, resolve)) resolve(null);
		});
	}
	const open = () =>
		dispatch(
			internal,
			{
				action: "review",
				item: { source: "example.org", text: "synthetic selection" },
			},
			{ url: "extension://review" },
		);
	const sender = {
		frameId: 0,
		url: "http://127.0.0.1:8080/workbench/#selection=" + ticket,
		tab: { id: 42 },
	};
	const collect = (s = sender) =>
		dispatch(external, { action: "collect", ticket }, s);
	await open();
	for (const invalid of [
		{ ...sender, frameId: 1 },
		{ ...sender, tab: { id: 1 } },
		{ ...sender, tab: { id: 42, incognito: true } },
		{ ...sender, url: "http://127.0.0.1:8081/workbench/" },
	])
		assert.equal(await collect(invalid), null);
	// Allow the worker's finally handler to release the per-ticket lock.
	await new Promise(setImmediate);
	const replies = await Promise.all([collect(), collect()]);
	assert.equal(replies.filter(Boolean).length, 1);
	assert.equal(replies.find(Boolean).text, "synthetic selection");
	assert.equal(await collect(), null);
	await open();
	currentTime += 120001;
	assert.equal(await collect(), null);
	alarm({ name: ticket });
	assert.equal(Object.keys(stored).length, 0);
});
