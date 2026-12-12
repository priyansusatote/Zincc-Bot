import { readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const dist = new URL("../dist/", import.meta.url);
const manifest = JSON.parse(
	await readFile(new URL(".vite/manifest.json", dist), "utf8"),
);
const startup = new Set();
function visit(key) {
	const chunk = manifest[key];
	if (startup.has(chunk.file)) return;
	startup.add(chunk.file);
	for (const dependency of chunk.imports ?? []) visit(dependency);
}
visit("index.html");
const assets = (await readdir(new URL("assets/", dist))).map(
	(name) => "assets/" + name,
);
async function check(label, paths, kib, compress = true) {
	if (!paths.length) throw Error("Missing assets for " + label);
	let bytes = 0;
	for (const path of paths) {
		const data = await readFile(new URL(path, dist));
		bytes += compress ? gzipSync(data).length : data.length;
	}
	console.log(label + " " + (bytes / 1024).toFixed(1) + " / " + kib + " KiB");
	if (bytes > kib * 1024) throw Error(label + " exceeds its budget");
}
await check("Initial JavaScript (gzip)", [...startup], 95);
await check(
	"Workspace masthead",
	assets.filter((s) => s.includes("zincc-titanium") && s.endsWith(".webp")),
	60,
	false,
);
await check(
	"All JavaScript (gzip)",
	assets.filter((s) => s.endsWith(".js")),
	220,
);
const css = assets.filter((s) => s.endsWith(".css"));
const toolStyles = manifest["src/ToolDesk.tsx"].css ?? [];
await check("On-demand tool library CSS (gzip)", toolStyles, 1.5);
const inboxCss = manifest["src/AgentInbox.tsx"].css ?? [];
await check(
	"Base stylesheets (gzip)",
	css.filter((s) => !inboxCss.includes(s) && !toolStyles.includes(s)),
	12,
);
await check("On-demand agent inbox CSS (gzip)", inboxCss, 2.5);
await check(
	"Companion image",
	assets.filter((s) => s.includes("zincc-companion") && s.endsWith(".webp")),
	40,
	false,
);
