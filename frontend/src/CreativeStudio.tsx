import { useEffect, useRef, useState, type RefObject } from "react";
import "./workspace-tools.css";
import { Eye, SlidersHorizontal } from "lucide-react";
import type { Session } from "./client";
import {
	bundle,
	dimensions,
	download,
	example,
	initial,
	paint,
	svg,
	unpack,
	valid,
	type Format,
	type Source,
} from "./studio-render";
import { captions, recordScene } from "./studio-video";
import { StudioWorld } from "./StudioWorld";
import { StudioImages } from "./StudioImages";
import { review } from "./studio-review";

type Receipt = {
	id: string;
	model: string;
	cost: string;
	rights: string;
	usage?: { inputTokens: number; outputTokens: number };
};

type Entry = { project: string; revision: number; title: string };
export function CreativeStudio({
	workspace,
	session,
	routes,
	dirtyRef,
}: {
	workspace: string;
	session: Session;
	routes: string[];
	dirtyRef: RefObject<boolean>;
}) {
	const base = `/api/workspaces/${workspace}/studio`;
	const [library, setLibrary] = useState<Entry[]>([]),
		[project, setProject] = useState<string>(() => crypto.randomUUID()),
		[latest, setLatest] = useState(0),
		[revision, setRevision] = useState(0);
	const [source, setSource] = useState<Source>({ ...initial }),
		[saved, setSaved] = useState<Source>(),
		[format, setFormat] = useState<Format>("Slide"),
		[prompt, setPrompt] = useState(""),
		[route, setRoute] = useState(routes[0] || "");
	const [playing, play] = useState(false);
	useEffect(() => {
		if (!playing) return;
		const start = performance.now();
		let frame = 0;
		function tick(now: number) {
			const elapsed = (now - start) / (Math.max(1, source.seconds) * 1000);
			setPosition(Math.min(1, elapsed));
			if (elapsed >= 1) play(false);
			else frame = requestAnimationFrame(tick);
		}
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, source.seconds]);
	const [position, setPosition] = useState(0),
		[camera, setCamera] = useState(0),
		[tone, setTone] = useState(false),
		[busy, setBusy] = useState(""),
		[notice, setNotice] = useState(""),
		[release, setRelease] = useState(""),
		[layerEdit, setLayerEdit] = useState("");
	const pending = useRef<AbortController | null>(null);
	const cancelJob = useRef<string | null>(null);
	const [approved, setApproved] = useState(false);
	const [feedbackTarget, setFeedbackTarget] = useState("");
	const [receipt, setReceipt] = useState<Receipt>(),
		[world, setWorld] = useState(false);
	const dirty = JSON.stringify(source) !== JSON.stringify(saved ?? initial);
	const unsaved = dirty || !!layerEdit;
	useEffect(() => {
		dirtyRef.current = unsaved;
		const warn = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = "";
		};
		if (unsaved) window.addEventListener("beforeunload", warn);
		return () => {
			dirtyRef.current = false;
			window.removeEventListener("beforeunload", warn);
		};
	}, [unsaved, dirtyRef]);
	const usable = valid(source);
	const headers = {
		"Content-Type": "application/json",
		[session.csrfHeader]: session.csrfToken,
	};
	useEffect(() => {
		const ctrl = new AbortController();
		fetch(base, { signal: ctrl.signal, cache: "no-store" })
			.then(async (r) => {
				if (!r.ok) throw Error();
				const items = await r.json();
				if (!ctrl.signal.aborted) setLibrary(items);
			})
			.catch(() => {
				if (!ctrl.signal.aborted)
					setNotice("Could not load the project library.");
			});
		return () => {
			ctrl.abort();
			pending.current?.abort();
		};
	}, [base]);
	async function run(name: string, fn: (signal: AbortSignal) => Promise<void>) {
		if (pending.current) return;
		const ctrl = new AbortController();
		pending.current = ctrl;
		setBusy(name);
		setNotice("");
		try {
			await fn(ctrl.signal);
		} catch (e) {
			setNotice(
				ctrl.signal.aborted
					? "Cancelled."
					: e instanceof Error
						? e.message
						: "The operation failed.",
			);
		} finally {
			cancelJob.current = null;
			pending.current = null;
			setBusy("");
		}
	}
	async function request(
		path: string,
		signal: AbortSignal,
		method = "GET",
		body?: unknown,
	) {
		const r = await fetch(base + path, {
			method,
			signal,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "same-origin",
		});
		if (!r.ok && path === "/generate") {
			const data = await r
				.clone()
				.json()
				.catch(() => null);
			if (typeof data?.detail === "string") throw Error(data.detail);
		}
		if (!r.ok)
			throw Error(
				(
					{
						400: "Check the brief and scene settings.",
						403: "Access is no longer available.",
						404: "This revision is unavailable.",
						409: "The project changed or reached its limit. Reopen it before saving.",
						429: "The model is busy. Try again later.",
						502: "The model returned an unusable scene or could not complete the request.",
					} as Record<number, string>
				)[r.status] ?? "The operation could not finish.",
			);
		return r;
	}
	function edit(s: Source) {
		play(false);
		setFeedbackTarget("");
		setSource(s);
		setRelease("");
		setApproved(false);
		setLayerEdit("");
	}
	function canReplace() {
		return !unsaved || window.confirm("Discard your unsaved edits?");
	}
	async function load(entry: Entry, version: number, signal: AbortSignal) {
		const data: Source = await (
			await request(`/${entry.project}/${version}`, signal)
		).json();
		const provenance = await request(
			`/${entry.project}/${version}/receipt`,
			signal,
		);
		setReceipt(provenance.status === 204 ? undefined : await provenance.json());
		const sharing = await (
			await request(`/${entry.project}/${version}/sharing`, signal)
		).json();
		edit(data);
		setApproved(sharing.approved);
		setRelease(sharing.release || "");
		setSaved(data);
		setProject(entry.project);
		setLatest(entry.revision);
		setRevision(version);
		setPosition(0);
	}
	function change<K extends keyof Source>(key: K, value: Source[K]) {
		edit({ ...source, [key]: value });
	}
	async function exportFile(kind: string, signal: AbortSignal) {
		const name = `zincc-${project}-r${revision}`;
		if (kind === "apng") {
			const path = `/${project}/${revision}`;
			let state = await (
				await request(path + "/render", signal, "POST")
			).json();
			const attempt = state.attempt;
			cancelJob.current = path + "/render/" + attempt;
			setBusy("Rendering APNG");
			for (let i = 0; i < 90 && state.state === "queued"; i++) {
				await new Promise((resolve) => setTimeout(resolve, 1000));
				signal.throwIfAborted();
				state = await (await request(path + "/render", signal)).json();
				if (state.attempt !== attempt)
					throw Error("A newer render attempt owns this revision.");
			}
			if (state.state !== "complete")
				throw Error(
					`Render is ${state.state}. Reopen this revision to check or retry.`,
				);
			download(
				await (await request(path + "/animation.apng", signal)).blob(),
				name + ".apng",
			);
			return;
		}
		if (kind === "docx" || kind === "odp") {
			download(
				await (
					await request(`/${project}/${revision}/office/${kind}`, signal)
				).blob(),
				name + "." + kind,
			);
			return;
		}
		if (kind === "document") {
			download(
				await (
					await request(`/${project}/${revision}/document`, signal)
				).blob(),
				name + ".html",
			);
			return;
		}
		if (kind === "video") {
			const blob = await recordScene(source, tone, signal, (t) =>
				setBusy(`Recording ${Math.round(t * 100)}%`),
			);
			download(blob, name + ".webm");
			return;
		}
		if (kind === "png") {
			const canvas = document.createElement("canvas");
			[canvas.width, canvas.height] = dimensions[format];
			await paint(canvas, source, format, position);
			const blob = await new Promise<Blob | null>((r) =>
				canvas.toBlob(r, "image/png"),
			);
			if (!blob) throw Error("PNG encoding failed.");
			download(blob, name + ".png");
			return;
		}
		const files: Record<string, [Blob, string]> = {
			scene: [new Blob([bundle(source)], { type: "text/html" }), ".scene.html"],
			source: [
				new Blob([JSON.stringify({ version: 1, source }, null, 2)], {
					type: "application/json",
				}),
				".json",
			],
			svg: [
				new Blob([svg(source, format, position, camera)], {
					type: "image/svg+xml",
				}),
				".svg",
			],
			caption: [captions(source), ".vtt"],
		};
		download(files[kind][0], name + files[kind][1]);
	}
	return (
		<section className="creative-studio" aria-label="Creative Studio">
			{!source.title && !unsaved && (
				<div className="scene-starts">
					{(["Slide", "Social", "Scene"] as const).map((type, i) => {
						const base = example();
						const title = [
							"Launch briefing",
							"Event announcement",
							"Motion study",
						][i];
						const accent = ["#ffc478", "#cbdcff", "#f6a9b8"][i];
						const template: Source = {
							...base,
							title,
							accent,
							brand: "",
							copy: "",
							background: ["#21233e", "#23403c", "#471b36"][i],
							layers: base.layers.map((l, k) => ({
								...l,
								shape: i === 0 ? l.shape : i === 1 ? "square" : "circle",
								color: k === 0 ? accent : l.color,
								x: 80 - k * 12,
								endY: 22 + k * 26,
							})),
						};
						return (
							<button
								key={type}
								type="button"
								disabled={!!busy}
								onClick={() => {
									edit(template);
									setFormat(type);
									setPosition(0);
								}}
							>
								<img
									alt=""
									src={
										"data:image/svg+xml;charset=utf-8," +
										encodeURIComponent(svg(template, type, 0, 0))
									}
								/>
								<strong>{title}</strong>
								<small>
									{type} · {dimensions[type].join(" × ")}
								</small>
							</button>
						);
					})}
				</div>
			)}
			<div className="studio-library">
				<label>
					Project
					<select
						disabled={!!busy}
						value={latest ? project : ""}
						onChange={(e) => {
							const item = library.find((p) => p.project === e.target.value);
							if (!canReplace()) return;
							if (item)
								void run("Opening", (s) => load(item, item.revision, s));
							else {
								edit({ ...initial });
								setSaved(undefined);
								setReceipt(undefined);
								setLatest(0);
								setRevision(0);
								setProject(crypto.randomUUID());
							}
						}}
					>
						<option value="">New project</option>
						{library.map((p) => (
							<option key={p.project} value={p.project}>
								{p.title}
							</option>
						))}
					</select>
				</label>
				{latest > 0 && (
					<label>
						Revision
						<select
							aria-label="Revision"
							disabled={!!busy}
							value={revision}
							onChange={(e) => {
								const v = Number(e.target.value);
								if (canReplace())
									void run("Opening", (s) =>
										load({ project, revision: latest, title: "" }, v, s),
									);
							}}
						>
							{Array.from({ length: latest }, (_, i) => latest - i).map((v) => (
								<option key={v}>{v}</option>
							))}
						</select>
					</label>
				)}
				<span
					className="revision-state"
					data-state={unsaved ? "waiting" : "ready"}
				>
					{unsaved
						? "Unsaved edits"
						: revision
							? `Saved · revision ${revision}`
							: "New draft"}
				</span>
				<a className="preview-jump" href="#studio-preview">
					Jump to preview
				</a>
			</div>
			<fieldset disabled={!!busy}>
				<div className="studio-columns">
					<div className="studio-editor">
						<h3 className="pane-heading">
							<SlidersHorizontal size={16} /> Design editor
						</h3>
						<details>
							<summary>Art direction</summary>
							{[
								["Midnight", "#12152b", "#98edda"],
								["Paprika", "#291513", "#ff9576"],
								["Orchid", "#21172f", "#cea3fc"],
							].map(([name, bg, accent]) => (
								<button
									type="button"
									key={name}
									disabled={!!layerEdit}
									onClick={() =>
										edit({
											...source,
											background: bg,
											accent,
											layers: source.layers.map((l, i) =>
												i % 2 ? l : { ...l, color: accent },
											),
										})
									}
								>
									{name}
								</button>
							))}
							<small>
								Updates the background, accent and alternating layers.
							</small>
						</details>
						<label>
							Creative brief
							<textarea
								value={prompt}
								maxLength={4800}
								onChange={(e) => setPrompt(e.target.value)}
								placeholder="Describe what you want to make or change…"
							/>
						</label>
						<label>
							Design model
							<select value={route} onChange={(e) => setRoute(e.target.value)}>
								{routes.map((r) => (
									<option key={r}>{r}</option>
								))}
							</select>
						</label>
						<button
							type="button"
							disabled={!prompt.trim() || !route}
							onClick={() =>
								void run("Designing", async (signal) => {
									let instruction = prompt;
									if (feedbackTarget)
										instruction +=
											"\nFeedback refers to " +
											JSON.stringify({
												revision,
												format,
												target: feedbackTarget,
												frameSeconds: position * source.seconds,
											}) +
											". Prefer to preserve other elements.";
									const next: { source: Source; receipt: Receipt } = await (
										await request("/generate", signal, "POST", {
											route,
											current: usable ? source : undefined,
											target: feedbackTarget || undefined,
											prompt: instruction,
										})
									).json();
									edit(next.source);
									setReceipt(next.receipt);
									setNotice("Generated draft ready for review.");
								})
							}
						>
							Generate design
						</button>
						<small>
							Your brief and current design go to the selected model.
						</small>
						{receipt && (
							<small>
								{receipt.model} · {receipt.cost}. {receipt.rights}
							</small>
						)}
						{!source.title && (
							<button type="button" onClick={() => edit(example())}>
								Open sample design
							</button>
						)}
						<label>
							Title
							<input
								maxLength={100}
								value={source.title}
								onChange={(e) => change("title", e.target.value)}
							/>
						</label>
						<label>
							Body text
							<textarea
								maxLength={2400}
								value={source.copy}
								onChange={(e) => change("copy", e.target.value)}
							/>
						</label>
						<details>
							<summary>Brand and artwork</summary>
							<label>
								Brand name
								<input
									maxLength={60}
									value={source.brand}
									onChange={(e) => change("brand", e.target.value)}
								/>
							</label>
							<label>
								Accent
								<input
									type="color"
									value={source.accent}
									onChange={(e) => change("accent", e.target.value)}
								/>
							</label>
							<label>
								Scene background
								<input
									type="color"
									value={source.background}
									onChange={(e) => change("background", e.target.value)}
								/>
							</label>
							<label>
								Attribution
								<input
									value={source.credit}
									maxLength={200}
									onChange={(e) => change("credit", e.target.value)}
								/>
							</label>
							<label>
								Duration (seconds)
								<input
									type="number"
									min="1"
									max="20"
									value={source.seconds}
									onChange={(e) => change("seconds", Number(e.target.value))}
								/>
							</label>
							<label>
								Scene layers (JSON)
								<textarea
									value={layerEdit || JSON.stringify(source.layers, null, 2)}
									onChange={(e) => setLayerEdit(e.target.value)}
								/>
							</label>
							<button
								type="button"
								disabled={!layerEdit}
								onClick={() => {
									try {
										const next = { ...source, layers: JSON.parse(layerEdit) };
										if (!valid(next)) throw Error();
										edit(next);
										setNotice("Scene layers applied.");
									} catch {
										setNotice(
											"Invalid layers. Check shape, color, positions, depth and size.",
										);
									}
								}}
							>
								Apply layers
							</button>
						</details>
						<button
							type="button"
							disabled={
								!usable || !!layerEdit || (!dirty && revision === latest)
							}
							onClick={() =>
								void run("Saving", async (signal) => {
									const item: Entry = await (
										await request("/" + project, signal, "PUT", {
											base: latest,
											generation: receipt?.id,
											source,
										})
									).json();
									setLibrary((old) => [
										item,
										...old.filter((e) => e.project !== project),
									]);
									setSaved(source);
									setLatest(item.revision);
									setRevision(item.revision);
									setNotice(`Saved revision ${item.revision}.`);
								})
							}
						>
							{revision && revision < latest
								? "Restore as new revision"
								: "Save revision"}
						</button>
					</div>
					<div className="studio-output" id="studio-preview" tabIndex={-1}>
						<h3 className="pane-heading">
							<Eye size={17} /> Preview
						</h3>
						<label>
							Preview format
							<select
								value={format}
								onChange={(e) => setFormat(e.target.value as Format)}
							>
								{Object.keys(dimensions).map((f) => (
									<option key={f}>{f}</option>
								))}
							</select>
						</label>
						{usable && (
							<button type="button" onClick={() => play(!playing)}>
								{playing ? "Pause preview" : "Play from start"}
							</button>
						)}
						{usable ? (
							<img
								className="studio-preview"
								alt={`${format} preview of ${source.title}`}
								src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg(source, format, position, camera))}`}
							/>
						) : (
							<p className="studio-empty">
								Start with a brief, an existing project, or the sample design.
							</p>
						)}
						{format === "Scene" && (
							<>
								<label>
									<input
										type="checkbox"
										checked={world}
										onChange={(e) => setWorld(e.target.checked)}
									/>{" "}
									Explore as a 3D block scene
								</label>
								{world && usable && (
									<StudioWorld source={source} position={position} />
								)}
								<label>
									Timeline
									<input
										type="range"
										min="0"
										max="1"
										step=".01"
										value={position}
										onChange={(e) => {
											play(false);
											setPosition(Number(e.target.value));
										}}
									/>
								</label>
								<label>
									Viewpoint
									<input
										type="range"
										min="-.5"
										max=".5"
										step=".01"
										value={camera}
										onChange={(e) => setCamera(Number(e.target.value))}
									/>
								</label>
								<label>
									<input
										type="checkbox"
										checked={tone}
										onChange={(e) => setTone(e.target.checked)}
									/>{" "}
									Include synthesized tone in WebM
								</label>
							</>
						)}
						{usable && (
							<label>
								Feedback target
								<select
									value={feedbackTarget}
									onChange={(e) => setFeedbackTarget(e.target.value)}
								>
									<option value="">Entire design</option>
									<option value="title">Title</option>
									<option value="copy">Body text</option>
									{source.layers.map((layer, i) => {
										const identity = `Layer ${i + 1} · ${layer.shape} · ${layer.color}`;
										return (
											<option key={identity} value={`layer-${i}`}>
												{identity}
											</option>
										);
									})}
								</select>
							</label>
						)}
						{usable && (
							<div className="studio-actions">
								{[false, true].map((repair) => (
									<button
										type="button"
										key={String(repair)}
										onClick={() =>
											void run("Reviewing", async (signal) => {
												const result = await review(source, repair, signal);
												if (result.source !== source) edit(result.source);
												setNotice(
													`Three frames checked. ${result.before.length} initial defects · ${result.attempts} ${result.attempts === 1 ? "repair attempt" : "repair attempts"}. ${result.defects.join(" ") || "Contrast and motion checks passed."}`,
												);
											})
										}
									>
										{repair ? "Try visual repairs" : "Check scene frames"}
									</button>
								))}
							</div>
						)}
						{revision > 0 && !dirty && (
							<a
								href={`${base}/${project}/${revision}/preview`}
								target="_blank"
								rel="noreferrer"
							>
								Preview private document and storyboard
							</a>
						)}
						<details key={revision ? "saved" : "draft"} open={revision > 0}>
							<summary>Export this revision</summary>
							{(!revision || unsaved) && (
								<p>Save your edits to enable downloads.</p>
							)}
							<div className="studio-actions">
								{Object.entries({
									document: "Document HTML",
									docx: "Word document",
									odp: "Editable presentation",
									apng: "Background animated PNG",
									svg: "Editable SVG",
									png: "PNG image",
									source: "Project JSON",
									scene: "Animated HTML",
									video: "Scene WebM",
									caption: "Scene captions",
								}).map(([k, v]) => (
									<button
										type="button"
										key={k}
										disabled={!usable || dirty || !revision || !!layerEdit}
										onClick={() =>
											void run("Exporting", (s) => exportFile(k, s))
										}
									>
										{v}
									</button>
								))}
							</div>
						</details>
						<label>
							Import scene or project
							<input
								type="file"
								accept=".json,.html,.svg"
								onChange={(e) => {
									const file = e.target.files?.[0];
									e.target.value = "";
									if (!file || !canReplace()) return;
									void run("Importing", async () => {
										if (file.size > 200000)
											throw Error("Use a project smaller than 200 KB.");
										const imported = unpack(await file.text());
										edit(imported);
										setProject(crypto.randomUUID());
										setRevision(0);
										setLatest(0);
										setSaved(undefined);
										setReceipt(undefined);
										setNotice("Imported as a new private draft.");
									});
								}}
							/>
						</label>
						<button
							type="button"
							disabled={!revision || unsaved || approved}
							onClick={() =>
								void run("Approving", async (signal) => {
									await request(
										`/${project}/${revision}/approve`,
										signal,
										"POST",
									);
									setApproved(true);
									setNotice(
										`Approved the brief and brand for revision ${revision}.`,
									);
								})
							}
						>
							{approved ? "Brief approved" : "Approve creative brief"}
						</button>
						<button
							type="button"
							disabled={!revision || unsaved || !approved}
							onClick={() =>
								void run("Publishing", async (signal) => {
									const item = await (
										await request(
											`/${project}/${revision}/publish`,
											signal,
											"POST",
										)
									).json();
									setRelease(item.id);
									setNotice(
										"Published this document revision to signed-in workspace members.",
									);
								})
							}
						>
							Publish document to this workspace
						</button>
						{release && (
							<p>
								<a
									href={`${base}/pages/${release}`}
									target="_blank"
									rel="noreferrer"
								>
									Open published revision
								</a>{" "}
								<button
									type="button"
									onClick={() =>
										void run("Withdrawing", async (signal) => {
											await request("/pages/" + release, signal, "DELETE");
											setRelease("");
											setNotice("Workspace publication withdrawn.");
										})
									}
								>
									Withdraw publication
								</button>
							</p>
						)}
					</div>
				</div>
			</fieldset>
			<StudioImages base={base} session={session} />
			{busy && (
				<p role="status">
					{busy}{" "}
					{(busy.startsWith("Recording") ||
						busy === "Designing" ||
						busy === "Rendering APNG") && (
						<button
							type="button"
							onClick={async () => {
								if (cancelJob.current) {
									try {
										await request(
											cancelJob.current,
											new AbortController().signal,
											"DELETE",
										);
									} catch {
										setNotice(
											"Could not confirm render cancellation. Reopen this revision to check.",
										);
										return;
									}
								}
								pending.current?.abort();
							}}
						>
							Cancel
						</button>
					)}
				</p>
			)}
			{notice && <p role="status">{notice}</p>}
		</section>
	);
}
