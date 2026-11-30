import { paint, type Source } from "./studio-render";

export type Review = {
	source: Source;
	defects: string[];
	attempts: number;
	before: string[];
};
// Inspect the rendered frames without inspecting model reasoning or a generated scene description.
async function inspect(source: Source) {
	const canvas = document.createElement("canvas");
	canvas.width = 960;
	canvas.height = 540;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) throw Error("Canvas unavailable.");
	const rgb = source.background
		.slice(1)
		.match(/../g)
		?.map((v) => parseInt(v, 16)) ?? [0, 0, 0];
	let previous: Uint8ClampedArray | undefined,
		contrast = 0,
		motion = 0;
	for (const t of [0, 0.5, 1]) {
		await paint(canvas, source, "Scene", t);
		const frame = context.getImageData(0, 0, canvas.width, canvas.height).data;
		for (let i = 0; i < frame.length; i += 32) {
			const distance = (other: ArrayLike<number>, at: number) =>
				Math.abs(frame[i] - other[at]) +
				Math.abs(frame[i + 1] - other[at + 1]) +
				Math.abs(frame[i + 2] - other[at + 2]);
			if (distance(rgb, 0) > 85) contrast++;
			if (previous && distance(previous, i) > 45) motion++;
		}
		previous = frame;
	}
	const defects: string[] = [];
	if (contrast < 1000)
		defects.push("Too little visible artwork at the sampled viewpoints.");
	if (motion < 250)
		defects.push("Little movement between the start, midpoint and end.");
	return defects;
}
export async function review(
	original: Source,
	repair: boolean,
	signal: AbortSignal,
): Promise<Review> {
	let source = original,
		defects = await inspect(source);
	const before = defects;
	let attempts = 0;
	while (repair && defects.length && attempts < 3 && source.layers.length) {
		signal.throwIfAborted();
		attempts++;
		const l = source.layers[0],
			contrast = defects.some((d) => d.includes("visible"));
		const bright = Number.parseInt(source.background.slice(1, 3), 16) > 128;
		const first = {
			...l,
			...(contrast
				? { color: bright ? "#14202c" : "#f5ecdc", size: Math.max(l.size, 25) }
				: {}),
			endX: l.x > 50 ? l.x - 25 : l.x + 25,
		};
		const candidate = { ...source, layers: [first, ...source.layers.slice(1)] };
		const next = await inspect(candidate);
		if (next.length >= defects.length) break;
		source = candidate;
		defects = next;
	}
	return { source, defects, attempts, before };
}
