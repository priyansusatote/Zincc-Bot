const button = document.querySelector("button");
const status = document.querySelector("#status");
try {
	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	const url = new URL(tab.url);
	if (!["http:", "https:"].includes(url.protocol) || tab.incognito)
		throw Error();
	const [frame] = await chrome.scripting.executeScript({
		target: { tabId: tab.id },
		func: () => ({
			origin: location.origin,
			text: window.getSelection()?.toString().trim().slice(0, 4000),
		}),
	});
	if (!frame.result?.text || frame.result.origin !== url.origin) throw Error();
	const item = { source: url.hostname, text: frame.result.text };
	document.querySelector("#source").textContent =
		item.source + " → local Zincc workbench";
	document.querySelector("#preview").textContent = item.text;
	button.disabled = false;
	button.onclick = async () => {
		button.disabled = true;
		try {
			if (!(await chrome.runtime.sendMessage({ action: "review", item })))
				throw Error();
			window.close();
		} catch {
			status.textContent =
				"Couldn’t open the review. Reopen this panel to try again.";
		}
	};
} catch {
	status.textContent =
		"Select text on an ordinary web page, then open this panel.";
}
