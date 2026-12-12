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
await check("Initial JavaScript (gzip)", [...startup], 98);
await check(
	"Workspace masthead",
	assets.filter((s) => s.includes("zincc-titanium") && s.endsWith(".webp")),
	60,
	false,
);
const art = manifest["src/Sculpture.tsx"];
if (startup.has(art.file)) throw Error("Decorative 3D must stay lazy");
await check("On-demand 3D scene (gzip)", [art.file], 3);
const plan = manifest["src/ActionPlan.tsx"];
if (startup.has(plan.file)) throw Error("Action planner must stay lazy");
await check("On-demand action planner (gzip)", [plan.file], 4);
await check(
	"Workspace JavaScript excluding planner and 3D (gzip)",
	assets.filter((s) => s.endsWith(".js") && s !== plan.file && s !== art.file),
	227,
);
await check(
	"All JavaScript (gzip)",
	assets.filter((s) => s.endsWith(".js")),
	234,
);
const css = assets.filter((s) => s.endsWith(".css"));
const toolStyles = [
	...(manifest["src/ToolDesk.tsx"].css ?? []),
	...(plan.css ?? []),
];
await check("On-demand tool library CSS (gzip)", toolStyles, 2.25);
const workspaceCss = css.filter((s) => s.includes("workspace-tools"));
await check("On-demand workspace control styles", workspaceCss, 1.5);
const answerCss = css.filter((s) => s.includes("/AnswerText-"));
await check("On-demand Markdown styles (gzip)", answerCss, 2.5);
const inboxCss = manifest["src/AgentInbox.tsx"].css ?? [];
await check(
	"Base stylesheets (gzip)",
	css.filter(
		(s) =>
			!inboxCss.includes(s) &&
			!answerCss.includes(s) &&
			!toolStyles.includes(s) &&
			!workspaceCss.includes(s),
	),
	17,
);
await check("On-demand agent inbox CSS (gzip)", inboxCss, 2.5);
await check(
	"Companion image",
	assets.filter((s) => s.includes("zincc-companion") && s.endsWith(".webp")),
	40,
	false,
);
