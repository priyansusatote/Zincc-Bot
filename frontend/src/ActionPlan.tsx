import { useState, useEffect } from "react";
import type { components } from "./generated/api";
import { AnswerText } from "./AnswerText";
import "./action-plan.css";

type S = components["schemas"];
type Reply = S["ToolReply"];
type Step = NonNullable<Reply["steps"]>[number];
type Call = Step & {
	id: string;
	context?: string;
	app?: string;
	slug?: string;
	args?: string;
	ticket?: string;
	receipt?: string;
	result?: string;
	label?: string;
	problem?: string;
	uncertain?: boolean;
};
type Props = {
	initial: string;
	route: string;
	status: Reply;
	request: (b: S["ToolCommand"]) => Promise<Reply>;
	work: (s: string, fn: () => Promise<void>) => Promise<void>;
};
const sources = [
	"apps",
	"web-search",
	"scholar-search",
	"get-news-search",
	"brand-search",
	"company-search",
];
const next = (s: Call): Call => ({
	task: s.task,
	id: s.id,
	source: s.source,
	dependent: s.dependent,
});
function pretty(v: string) {
	try {
		return JSON.stringify(JSON.parse(v), null, 2);
	} catch {
		return v;
	}
}
export default function ActionPlan({
	initial,
	route,
	status,
	request,
	work,
}: Props) {
	const [goal, setGoal] = useState(initial);
	const [rows, set] = useState<Call[]>([]);
	const [progress, report] = useState("");
	const [excerpt, share] = useState("");
	const [answer, write] = useState("");
	const [offered, offer] = useState(false);
	const start = rows.findIndex((r) => !r.receipt);
	const end = rows.findIndex((r, i) => i > start && r.dependent);
	const batch = start < 0 ? [] : rows.slice(start, end < 0 ? undefined : end);
	const review = batch.length > 0 && batch.every((r) => !!r.ticket);
	const drafted = batch.length > 0 && batch.every((r) => !!r.slug && !!r.args);
	const stopped = rows.some((r) => r.uncertain);
	const done = start === -1 && !!rows.length;
	function update(i: number, data: Partial<Call>) {
		set((old) => old.map((r, k) => (k === i ? { ...r, ...data } : r)));
	}
	function change(i: number, data: Partial<Step>) {
		set((old) => old.map((r, k) => (k === i ? { ...next(r), ...data } : r)));
	}
	async function prepare() {
		for (const [offset, r] of batch.entries()) {
			const i = start + offset;
			if (r.slug && r.args) continue;
			report("Finding an action for step " + (i + 1));
			try {
				const context = sources.includes(r.source) && r.source !== "apps";
				const remote = r.source.startsWith("mcp.");
				const item = context
					? { app: "context.dev", slug: r.source }
					: remote
						? { app: r.source, slug: r.task.trim() }
						: (await request({ operation: "search", query: r.task }))
								.items?.[0];
				if (!item) throw Error();
				const spec = await request({
					operation: "inspect",
					app: item.app,
					slug: item.slug,
				});
				const tool = spec.tool;
				if (!tool) throw Error();
				const { app, slug } = tool;
				if (!tool.publicTool && !status.links?.includes(app)) {
					update(i, {
						problem:
							"Connect " +
							app +
							" from Browse apps first, then come back to this plan.",
					});
					return;
				}
				report("Drafting " + slug);
				const needsInput =
					Object.keys(spec.schema?.properties ?? {}).length > 0;
				const args = context
					? JSON.stringify({ query: r.task })
					: !needsInput || remote
						? "{}"
						: (
								await request({
									operation: "draft",
									arguments: r.context,
									route,
									app,
									slug,
									query: r.task,
								})
							).arguments;
				if (!args) throw Error();
				update(i, {
					app,
					slug,
					label: tool.name,
					args,
					problem: "",
				});
			} catch {
				update(i, {
					problem:
						"No action prepared. Check the app name, connection or exact action ID.",
				});
				return;
			}
		}
	}
	async function check() {
		for (const [offset, r] of batch.entries()) {
			const i = start + offset;
			report("Checking step " + (i + 1));
			try {
				const validated = await request({
					operation: "preview",
					arguments: r.args,
					app: r.app,
					slug: r.slug,
				});
				if (
					!validated.ticket ||
					!validated.arguments ||
					validated.action !== r.slug
				)
					throw Error();
				update(i, {
					ticket: validated.ticket,
					args: validated.arguments,
					problem: "",
				});
			} catch {
				update(i, {
					problem:
						"Check the JSON values, required fields and account consent.",
				});
				return;
			}
		}
	}
	const [parent, parentId] = useState<string>();
	const [jobs, listJobs] = useState<Reply["runs"]>();
	const [watch, setWatch] = useState("");
	const [disconnected, reconnect] = useState(false);
	function applyState(v: Reply) {
		if (!v.checkpoint || !v.ticket) throw Error();
		const saved: Call[] = JSON.parse(v.checkpoint);
		const failed = v.state === "stopped" || v.state === "continued";
		set(
			saved.map((r, i) => ({
				...r,
				id: r.ticket ?? String(i),
				receipt: r.result != null ? r.ticket : undefined,
				uncertain: failed && r.result == null,
				problem:
					failed && i === saved.findIndex((c) => c.result == null)
						? "Stopped. Check Activity and the destination before starting another plan."
						: undefined,
			})),
		);
		parentId(v.state === "waiting" ? v.ticket : undefined);
		setWatch(v.state === "queued" || v.state === "running" ? v.ticket : "");
		reconnect(false);
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: Only change subscriptions when the tracked ID changes.
	useEffect(() => {
		if (!watch) return;
		let closed = false;
		let timer: ReturnType<typeof setTimeout>;
		async function poll() {
			try {
				const v = await request({ operation: "resume", ticket: watch });
				if (!closed) applyState(v);
			} catch {
				if (!closed) reconnect(true);
			}
			if (!closed) timer = setTimeout(poll, 1800);
		}
		timer = setTimeout(poll, 750);
		return () => {
			closed = true;
			clearTimeout(timer);
		};
	}, [watch]);
	async function execute() {
		const calls = rows
			.slice(start)
			.map(({ task, source, dependent, app, slug, args, ticket }, i) =>
				i < batch.length
					? { task, source, dependent, app, slug, args, ticket }
					: { task, source, dependent },
			);
		applyState(
			await request({
				operation: "queue",
				ticket: batch[0].ticket,
				arguments: JSON.stringify({ previous: parent, calls }),
			}),
		);
	}
	function run(job: () => Promise<void>) {
		void work("Working on plan", async () => {
			try {
				await job();
			} finally {
				report("");
			}
		});
	}
	return (
		<section className="action-plan">
			{rows.length === 0 ? (
				<>
					<button
						type="button"
						onClick={() =>
							run(async () =>
								listJobs((await request({ operation: "runs" })).runs ?? []),
							)
						}
					>
						Resume a plan
					</button>
					{jobs?.length === 0 && <p>No saved plans yet.</p>}
					{jobs?.map((j) => (
						<button
							key={j.id}
							type="button"
							onClick={() =>
								run(async () =>
									applyState(
										await request({ operation: "resume", ticket: j.id }),
									),
								)
							}
						>
							{j.state} · {new Date(j.created).toLocaleString()} ·{" "}
							{j.id.slice(0, 8)}
						</button>
					))}
					<h3>What outcome do you want?</h3>
					<textarea
						rows={4}
						value={goal}
						maxLength={2000}
						aria-label="Plan goal"
						onChange={(e) => setGoal(e.target.value)}
						placeholder="Research battery recycling papers and find recent news, then draft a Slack update."
					/>
					<p>
						{route} proposes up to four actions. Review destinations and inputs
						before running. Each provider may charge for calls.
					</p>
					<button
						type="button"
						className="primary"
						disabled={!goal.trim()}
						onClick={() =>
							run(async () => {
								const r = await request({
									operation: "plan",
									route,
									query: goal,
								});
								if (!r.steps?.length) throw Error();
								set(r.steps.map((s) => ({ ...s, id: crypto.randomUUID() })));
							})
						}
					>
						Create plan
					</button>
					<button
						type="button"
						onClick={() =>
							set([
								{
									id: crypto.randomUUID(),
									task: goal,
									source: "apps",
									dependent: false,
								},
							])
						}
					>
						Plan manually
					</button>
				</>
			) : (
				<>
					<header>
						<strong>
							{done
								? "Plan completed"
								: stopped
									? "Plan stopped"
									: "Action plan"}
						</strong>
						<small>
							{rows.filter((r) => r.receipt).length} / {rows.length} complete
						</small>
					</header>
					{watch && (
						<p role="status">
							{disconnected
								? "Reconnecting to your plan…"
								: "Running in the background · you can close this window."}
						</p>
					)}
					<progress
						value={rows.filter((r) => r.receipt).length}
						max={rows.length}
					/>
					<ol>
						{rows.map((r, i) => {
							const active = batch.includes(r);
							return (
								<li key={r.id} data-ready={!!r.receipt}>
									{r.receipt ? (
										<>
											<strong>
												{r.label === r.slug
													? r.slug?.replaceAll("-", " ")
													: r.label || r.slug}
											</strong>
											<small>Receipt · {r.receipt}</small>
											<details>
												<summary>View result</summary>
												<pre>{pretty(r.result ?? "")}</pre>
											</details>
										</>
									) : (
										<>
											{review && !active ? (
												<small>Later · {r.task}</small>
											) : r.slug ? (
												<>
													<strong>
														{r.label === r.slug
															? r.slug?.replaceAll("-", " ")
															: r.label || r.slug}
													</strong>
													<small>
														{r.app} · {r.slug}
													</small>
													{review || stopped ? (
														<pre>{r.args}</pre>
													) : (
														<textarea
															aria-label={"Inputs for step " + (i + 1)}
															rows={4}
															value={r.args}
															onChange={(e) =>
																update(i, {
																	args: e.target.value,
																	ticket: undefined,
																})
															}
														/>
													)}
													{!review && !stopped && (
														<button type="button" onClick={() => change(i, {})}>
															Change action
														</button>
													)}
												</>
											) : (
												<>
													<select
														aria-label={"Source for step " + (i + 1)}
														value={r.source}
														disabled={review || stopped}
														onChange={(e) =>
															change(i, { source: e.target.value })
														}
													>
														{[...sources, ...(status.servers ?? [])].map(
															(s) => (
																<option value={s} key={s}>
																	{s === "apps"
																		? "Composio"
																		: s.startsWith("mcp.")
																			? s
																			: "Context.dev · " + s}
																</option>
															),
														)}
													</select>
													<textarea
														aria-label={"Task for step " + (i + 1)}
														rows={2}
														maxLength={2000}
														disabled={review || stopped}
														value={r.task}
														placeholder={
															r.source.startsWith("mcp.")
																? "Exact MCP action name"
																: "Describe an action or enter its ID"
														}
														onChange={(e) =>
															change(i, { task: e.target.value })
														}
													/>
													{i > 0 && (
														<label>
															<input
																type="checkbox"
																checked={r.dependent}
																disabled={review || stopped}
																onChange={(e) =>
																	change(i, { dependent: e.target.checked })
																}
															/>{" "}
															Pause before this action
														</label>
													)}
													{r.dependent && i === start && (
														<p>
															Review earlier results above. Add only the details
															this app needs to the task before preparing it.
														</p>
													)}
													{i === start && i > 0 && r.source === "apps" && (
														<details>
															<summary>Use an earlier result</summary>
															{rows.slice(0, i).map((prev) => (
																<button
																	type="button"
																	key={prev.id}
																	onClick={() =>
																		update(i, {
																			context: prev.result?.slice(0, 4000),
																		})
																	}
																>
																	Insert {prev.slug}
																</button>
															))}
														</details>
													)}
													{r.context !== undefined && (
														<label>
															Review excerpt for {route}. Preparing sends it to
															the model only. Check for private data in drafted
															inputs.
															<textarea
																rows={4}
																maxLength={4000}
																value={r.context}
																onChange={(e) =>
																	update(i, { context: e.target.value })
																}
															/>
														</label>
													)}
													{!active && <small>Waiting for earlier steps</small>}
												</>
											)}
											{!review && !stopped && rows.length > 1 && (
												<button
													type="button"
													onClick={() => set(rows.filter((_, n) => n !== i))}
												>
													Remove step
												</button>
											)}
											{r.problem && <p role="alert">{r.problem}</p>}
										</>
									)}
								</li>
							);
						})}
					</ol>
					{progress && <strong role="status">{progress}</strong>}
					{!review && !stopped && !done && (
						<>
							{rows.length < 4 && (
								<button
									type="button"
									onClick={() =>
										set([
											...rows,
											{
												id: crypto.randomUUID(),
												task: "",
												source: "apps",
												dependent: false,
											},
										])
									}
								>
									Add step
								</button>
							)}
							<p>
								Preparation sends each active task to its chosen discovery
								service and may send the task and schema to {route}. Approved
								results are stored for recovery.
							</p>
							<button
								type="button"
								className="primary"
								disabled={batch.some((r) => !r.task.trim())}
								onClick={() => run(drafted ? check : prepare)}
							>
								{drafted ? "Review calls" : "Prepare actions"}
							</button>
						</>
					)}
					{review && !stopped && !watch && (
						<>
							<p>
								Calls can change external data. Approve within five minutes.
								Approved calls continue on the server. Results are saved
								encrypted. Later steps marked for review wait for you.
							</p>
							<button
								type="button"
								onClick={() =>
									set(rows.map((r) => ({ ...r, ticket: undefined })))
								}
							>
								Edit calls
							</button>
							<button
								type="button"
								className="primary"
								onClick={() => run(execute)}
							>
								Approve and run {batch.length}{" "}
								{batch.length === 1 ? "call" : "calls"}
							</button>
						</>
					)}
					{done && (
						<>
							<button
								type="button"
								onClick={() => {
									share(
										rows
											.map((r) => r.slug + "\n" + r.result?.slice(0, 1850))
											.join("\n\n")
											.slice(0, 8000),
									);
									offer(true);
								}}
							>
								Prepare combined brief
							</button>
							{offered && !answer && (
								<>
									<label>
										Review excerpts for {route}
										<textarea
											value={excerpt}
											maxLength={8000}
											rows={6}
											onChange={(e) => share(e.target.value)}
										/>
									</label>
									<p>
										Remove sensitive details. Only the edited text goes to the
										model.
									</p>
									<button
										type="button"
										disabled={!excerpt.trim()}
										onClick={() =>
											run(async () => {
												const v = await request({
													operation: "explain",
													ticket: rows.at(-1)?.receipt,
													route,
													arguments: excerpt,
												});
												write(v.result ?? "");
											})
										}
									>
										Summarize excerpts
									</button>
								</>
							)}
							{answer && <AnswerText text={answer} complete />}
						</>
					)}
					<button
						type="button"
						onClick={() => {
							set([]);
							setWatch("");
							parentId(undefined);
							listJobs(undefined);
							offer(false);
							write("");
							share("");
						}}
					>
						New plan
					</button>
				</>
			)}
		</section>
	);
}
