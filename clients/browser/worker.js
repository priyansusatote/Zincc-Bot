const destination = "http://127.0.0.1:8080/workbench/";
const storage = chrome.storage.session;
const consuming = new Set();
const valid = (t) => typeof t === "string" && /^[a-f0-9-]{36}$/.test(t);
chrome.runtime.onMessage.addListener((message, sender, respond) => {
	if (
		sender.url !== chrome.runtime.getURL("review.html") ||
		message?.action !== "review"
	)
		return;
	const item = message.item;
	if (
		!item ||
		typeof item.text !== "string" ||
		!item.text.length ||
		item.text.length > 4000 ||
		typeof item.source !== "string" ||
		item.source.length > 253
	)
		return;
	(async () => {
		const ticket = crypto.randomUUID();
		const tab = await chrome.tabs.create({ url: "about:blank", active: false });
		try {
			await storage.set({
				[ticket]: { ...item, tab: tab.id, expires: Date.now() + 120000 },
			});
			await chrome.alarms.create(ticket, { when: Date.now() + 120000 });
			await chrome.tabs.update(tab.id, {
				url: destination + "#selection=" + ticket,
				active: true,
			});
			respond(true);
		} catch {
			await storage.remove(ticket);
			await chrome.tabs.remove(tab.id);
			respond(false);
		}
	})().catch(() => respond(false));
	return true;
});
chrome.runtime.onMessageExternal.addListener((msg, sender, respond) => {
	if (
		sender.frameId !== 0 ||
		sender.url?.split("#")[0] !== destination ||
		sender.tab?.incognito ||
		!sender.tab?.id ||
		!valid(msg?.ticket) ||
		msg.action !== "collect" ||
		consuming.has(msg.ticket)
	)
		return;
	consuming.add(msg.ticket);
	(async () => {
		const item = (await storage.get(msg.ticket))[msg.ticket];
		if (!item || item.tab !== sender.tab.id || item.expires <= Date.now())
			return respond(null);
		await storage.remove(msg.ticket);
		respond({ source: item.source, text: item.text });
	})()
		.catch(() => respond(null))
		.finally(() => consuming.delete(msg.ticket));
	return true;
});
chrome.alarms.onAlarm.addListener((alarm) => {
	if (valid(alarm.name)) void storage.remove(alarm.name);
});
