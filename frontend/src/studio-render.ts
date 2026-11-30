export type Layer = {
	shape: "circle" | "square" | "triangle";
	color: string;
	x: number;
	y: number;
	endX: number;
	endY: number;
	size: number;
	depth: number;
};
export type Source = {
	title: string;
	copy: string;
	brand: string;
	accent: string;
	background: string;
	credit: string;
	seconds: number;
	layers: Layer[];
};
export type Format = "Slide" | "Social" | "Scene";
export const dimensions: Record<Format, [number, number]> = {
	Slide: [1280, 720],
	Social: [1080, 1080],
	Scene: [960, 540],
};
export const initial: Source = {
	title: "",
	copy: "",
	brand: "",
	accent: "#eba567",
	background: "#182939",
	credit: "",
	seconds: 5,
	layers: [],
};
export function example(): Source {
	return {
		...initial,
		title: "After the tide",
		copy: "A field guide to the quiet hours along the coast.",
		brand: "Field Notes",
		layers: [
			{
				shape: "circle",
				color: "#eda563",
				x: 66,
				y: 26,
				endX: 54,
				endY: 36,
				size: 28,
				depth: 6,
			},
			{
				shape: "triangle",
				color: "#487577",
				x: 40,
				y: 79,
				endX: 46,
				endY: 73,
				size: 56,
				depth: 4,
			},
			{
				shape: "triangle",
				color: "#30504e",
				x: 78,
				y: 86,
				endX: 70,
				endY: 83,
				size: 53,
				depth: 2,
			},
		],
	};
}
function xml(s: string) {
	return s.replace(
		/[&<>"']/g,
		(ch) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&apos;",
			})[ch] ?? "",
	);
}
export function valid(s: unknown): s is Source {
	if (typeof s !== "object" || !s) return false;
	const a = s as Source;
	const text = (v: unknown, n: number) =>
		typeof v === "string" &&
		v.length <= n &&
		!Array.from(v).some(
			(c) => c.charCodeAt(0) < 32 && c !== "\n" && c !== "\t",
		);
	const color = (v: unknown) =>
		typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
	const num = (v: number, min: number, max: number) =>
		Number.isInteger(v) && v >= min && v <= max;
	return (
		text(a.title, 100) &&
		!!a.title.trim() &&
		text(a.copy, 2400) &&
		text(a.brand, 60) &&
		text(a.credit, 200) &&
		color(a.accent) &&
		color(a.background) &&
		num(a.seconds, 1, 20) &&
		Array.isArray(a.layers) &&
		a.layers.length <= 48 &&
		a.layers.every(
			(l) =>
				l &&
				["circle", "square", "triangle"].includes(l.shape) &&
				color(l.color) &&
				[l.x, l.y, l.endX, l.endY].every((v) => num(v, 0, 100)) &&
				num(l.depth, 1, 10) &&
				num(l.size, 1, 60),
		)
	);
}
function lines(
	text: string,
	width: number,
	size: number,
	count: number,
): string[] {
	const context = document.createElement("canvas").getContext("2d");
	if (!context) return [];
	context.font = `${size}px sans-serif`;
	const list: string[] = [];
	let current = "";
	for (const word of text.trim().split(/\s+/u)) {
		if (
			context.measureText(`${current} ${word}`.trim()).width > width &&
			current
		) {
			list.push(current);
			current = "";
		}
		for (const ch of word) {
			if (context.measureText(current + ch).width > width && current) {
				list.push(current);
				current = "";
			}
			current += ch;
		}
		current += " ";
	}
	if (current.trim()) list.push(current.trimEnd());
	if (list.length > count) {
		list.length = count;
		list[count - 1] = list[count - 1].trimEnd().slice(0, -1) + "…";
	}
	return list;
}
// Preview and export share the same normalized timeline. camera is a bounded horizontal viewpoint offset.
export function svg(
	s: Source,
	format: Format,
	progress: number,
	camera = 0,
	animate = false,
): string {
	const [w, h] = dimensions[format],
		scene = format === "Scene",
		social = format === "Social";
	const left = scene ? 0 : social ? 0 : w * 0.53,
		top = scene ? 0 : social ? h * 0.47 : 0,
		pw = w - left,
		ph = h - top;
	const time = Math.max(0, Math.min(1, progress));
	const objects = [...s.layers]
		.sort((a, b) => b.depth - a.depth)
		.map((l) => {
			const radius = (l.size * Math.min(pw, ph)) / 100;
			const pos = (x: number, y: number) => [
				left + (x * pw) / 100 + (camera * pw) / (l.depth + 1),
				top + (y * ph) / 100,
			];
			const start = pos(l.x, l.y),
				end = pos(l.endX, l.endY);
			const x = start[0] + (end[0] - start[0]) * time,
				y = start[1] + (end[1] - start[1]) * time;
			const shape =
				l.shape === "circle"
					? `<circle r="${radius / 2}"/>`
					: l.shape === "square"
						? `<rect x="${-radius / 2}" y="${-radius / 2}" width="${radius}" height="${radius}"/>`
						: `<path d="M0 ${-radius / 2} l${radius / 2} ${radius} h${-radius}z"/>`;
			const motion = animate
				? `<animateTransform attributeName="transform" type="translate" from="${start.join(" ")}" to="${end.join(" ")}" dur="${s.seconds}s" fill="freeze"/>`
				: "";
			return `<g fill="${xml(l.color)}" transform="translate(${x} ${y})">${motion}${shape}</g>`;
		})
		.join("");
	const pad = w * 0.055,
		tw = social ? w - 2 * pad : left - pad * 1.7,
		font = social ? 70 : 58;
	const heading = lines(s.title, tw, font, 3),
		bodySize = social ? 31 : 27;
	const labels = (rows: string[], y: number, size: number, fill: string) =>
		rows
			.map(
				(t, i) =>
					`<text x="${pad}" y="${y + i * size * 1.18}" font-size="${size}" fill="${fill}">${xml(t)}</text>`,
			)
			.join("");
	const bodyY = pad + 144 + heading.length * font * 1.18;
	const last = social ? top - 20 : h - 40;
	const bodyRows = Math.max(
		0,
		Math.min(5, Math.floor((last - bodyY) / 1.18 / bodySize) + 1),
	);
	const text = scene
		? ""
		: `<rect width="${social ? w : left}" height="${social ? top : h}" fill="#f7f5ef"/><rect x="${pad}" y="${pad * 0.65}" width="42" height="6" fill="${xml(s.accent)}"/>${labels(lines(s.brand, tw, 22, 1), pad * 0.65 + 42, 22, "#4b4f55")}${labels(heading, pad + 110, font, "#15222e")}${labels(bodyRows ? lines(s.copy, tw, bodySize, bodyRows) : [], bodyY, bodySize, "#374957")}`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif" role="img"><title>${xml(s.title)}</title><desc>${xml(s.credit)}</desc><rect width="${w}" height="${h}" fill="${xml(s.background)}"/><defs><clipPath id="art"><rect x="${left}" y="${top}" width="${pw}" height="${ph}"/></clipPath></defs><g clip-path="url(#art)">${objects}</g>${text}</svg>`;
}
export function download(blob: Blob, name: string) {
	const url = URL.createObjectURL(blob),
		a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function paint(
	canvas: HTMLCanvasElement,
	source: Source,
	format: Format,
	t: number,
) {
	const image = new Image(),
		url = URL.createObjectURL(
			new Blob([svg(source, format, t)], { type: "image/svg+xml" }),
		);
	try {
		image.src = url;
		await image.decode();
		const ctx = canvas.getContext("2d");
		if (!ctx) throw Error("Canvas is unavailable.");
		ctx.drawImage(image, 0, 0);
	} finally {
		URL.revokeObjectURL(url);
	}
}
export function bundle(source: Source) {
	const data = JSON.stringify({ version: 1, source }).replace(/</g, "\\u003c");
	return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${xml(source.title)}</title><style>body{margin:0;background:#182939}svg{width:100vw;height:100vh;display:block}</style>${svg(source, "Scene", 0, 0, true)}<script type="application/json" id="zincc-source">${data}</script>`;
}
export function unpack(input: string): Source {
	// Read only our embedded JSON. Imported HTML is never mounted or parsed as a live document.
	const marker = '<script type="application/json" id="zincc-source">';
	const start = input.indexOf(marker);
	if (input.trimStart().startsWith("<") && start < 0) return adaptSvg(input);
	const raw =
		start < 0
			? input
			: input.slice(
					start + marker.length,
					input.indexOf("</script>", start + marker.length),
				);
	const manifest = JSON.parse(raw);
	if (manifest.version !== 1 || !valid(manifest.source))
		throw Error("Unsupported or invalid project manifest.");
	return manifest.source;
}

// Adapt primitive geometry only. Imported nodes never enter the document or the exported source.
function adaptSvg(input: string): Source {
	const unsupported = () =>
		Error(
			"Unsupported import. Use a single SVG (or HTML containing it) with a 0 0 100 100 viewBox, circles and squares. Scripts, external assets, transforms and CSS require adaptation.",
		);
	if (
		input.length > 200000 ||
		/<!ENTITY|<!DOCTYPE[^>]*\[|<\?|\b(?:href|src|style|on\w+)\s*=|<(?:script|style|link|img|iframe|object|embed|base)\b/i.test(
			input,
		)
	)
		throw unsupported();
	const match = input
		.trim()
		.match(
			/^(?:<!doctype html>\s*)?(?:<html>\s*)?(?:<body>\s*)?(<svg\b[\s\S]*<\/svg>)(?:\s*<\/body>)?(?:\s*<\/html>)?$/i,
		);
	if (!match) throw unsupported();
	const parsed = new DOMParser().parseFromString(match[1], "application/xml");
	const root = parsed.documentElement,
		art: Layer[] = [];
	if (
		root.localName !== "svg" ||
		root.getAttribute("viewBox")?.trim() !== "0 0 100 100" ||
		root.children.length > 49 ||
		Array.from(root.attributes).some(
			(a) => !["xmlns", "viewBox", "width", "height"].includes(a.name),
		)
	)
		throw unsupported();
	let title = "Imported artwork";
	for (const el of Array.from(root.children)) {
		if (el.children.length) throw unsupported();
		if (el.localName === "title") {
			title = el.textContent?.trim() || title;
			continue;
		}
		const circle = el.localName === "circle";
		if (!circle && el.localName !== "rect") throw unsupported();
		const attrs = circle
			? ["cx", "cy", "r", "fill"]
			: ["x", "y", "width", "height", "fill"];
		if (Array.from(el.attributes).some((a) => !attrs.includes(a.name)))
			throw unsupported();
		const number = (key: string) =>
			el.hasAttribute(key) ? Number(el.getAttribute(key)) : Number.NaN;
		const size = circle ? number("r") * 2 : number("width");
		if (!circle && size !== number("height")) throw unsupported();
		const x = circle ? number("cx") : number("x") + size / 2,
			y = circle ? number("cy") : number("y") + size / 2;
		art.push({
			shape: circle ? "circle" : "square",
			x,
			y,
			endX: x,
			endY: y,
			size,
			depth: 5,
			color: el.getAttribute("fill") ?? "#000000",
		});
	}
	const s = { ...initial, title, layers: art };
	if (!art.length || !valid(s)) throw unsupported();
	return s;
}
