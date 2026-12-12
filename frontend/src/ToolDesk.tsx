import { useState, useEffect, useRef } from "react";
import { client, check, ApiError, type Session } from "./client";
import type { components } from "./generated/api";
import { AnswerText } from "./AnswerText";
import { lazy, Suspense } from "react";
const ActionPlan = lazy(() => import("./ActionPlan"));
import "./tool-desk.css";

type S = components["schemas"];
type Command = S["ToolCommand"];
type Reply = S["ToolReply"];
type Item = S["ToolItem"];
type Props = {
	workspace: string;
	session: Session;
	route?: string;
	initial?: string;
	toolkit?: string;
	research?: boolean;
	match?: boolean;
	plan?: boolean;
	close: () => void;
};
const researchTools = [
	"web-search",
	"scholar-search",
	"get-news-search",
	"brand-search",
	"company-search",
];
function pretty(value: string) {
	try {
		return JSON.stringify(JSON.parse(value), null, 2);
	} catch {
		return value;
	}
}
function Arguments({
	schema,
	args,
	edit,
}: {
	schema: Reply["schema"];
	args: string;
	edit: (s: string) => void;
}) {
	const required = Array.isArray(schema?.required) ? schema.required : [];
	const properties = (schema?.properties ?? {}) as Record<
		string,
		{ type?: string; description?: string; enum?: string[] }
	>;
	let current: Record<string, unknown>;
	try {
		current = JSON.parse(args);
		if (!current || Array.isArray(current) || typeof current !== "object")
			return null;
	} catch {
		return null;
	}
	const keys = Object.keys(properties)
		.filter(
			(k) =>
				["string", "integer", "number", "boolean"].includes(
					properties[k]?.type ?? "",
				) && !/secret|token|password|api.?key/i.test(k),
		)
		.sort(
			(a, b) => Number(required.includes(b)) - Number(required.includes(a)),
		);
	if (!keys.length) return null;
	return (
		<div className="catalog-grid">
			{keys.slice(0, 10).map((key) => {
				const field = properties[key];
				const options =
					field.type === "boolean" ? ["true", "false"] : field.enum;
				function update(value: string) {
					const next = { ...current };
					if (!value) delete next[key];
					else
						next[key] =
							field.type === "boolean"
								? value === "true"
								: field.type === "string"
									? value
									: Number(value);
					edit(JSON.stringify(next, null, 2));
				}
				return (
					<label
						key={key}
						htmlFor={"tool-field-" + encodeURIComponent(key)}
						title={field.description}
					>
						{key.replaceAll("_", " ")}
						{required.includes(key) ? " *" : ""}
						{options?.length ? (
							<select
								id={"tool-field-" + encodeURIComponent(key)}
								value={String(current[key] ?? "")}
								onChange={(e) => update(e.target.value)}
							>
								<option value="">Default</option>
								{options.map((o) => (
									<option key={o}>{o}</option>
								))}
							</select>
						) : (
							<input
								type={field.type === "string" ? "text" : "number"}
								maxLength={4000}
								placeholder={field.description?.slice(0, 55)}
								id={"tool-field-" + encodeURIComponent(key)}
								value={String(current[key] ?? "")}
								onChange={(e) => update(e.target.value)}
							/>
						)}
					</label>
				);
			})}
		</div>
	);
}
function Results({ reply }: { reply: Reply }) {
	const raw = reply.result ?? "";
	let rows: unknown[] = [];
	try {
		const data = JSON.parse(raw);
		const list = data.results ?? data.items ?? data.data ?? data;
		if (Array.isArray(list)) rows = list.slice(0, 15);
	} catch {
		/* Long provider responses have a bounded text preview. */
	}
	return (
		<section aria-label="Tool result">
			<h3>Completed</h3>
			<small>Receipt · {reply.receipt}</small>
			{rows.map((row, index) => {
				if (!row || typeof row !== "object") return null;
				const entry = row as Record<string, unknown>;
				const title = entry.title ?? entry.name ?? entry.headline;
				if (typeof title !== "string") return null;
				const url = entry.url ?? entry.html_url ?? entry.link;
				const text = entry.description ?? entry.snippet ?? entry.summary;
				return (
					// biome-ignore lint/suspicious/noArrayIndexKey: immutable response with potentially duplicate entries
					<article key={index + "-" + title}>
						{typeof url === "string" && /^https:\/\//i.test(url) ? (
							<a href={url} target="_blank" rel="noreferrer">
								{title} ↗
							</a>
						) : (
							<strong>{title}</strong>
						)}
						{typeof text === "string" && <p>{text.slice(0, 400)}</p>}
					</article>
				);
			})}
			<details
				open={
					!rows.some(
						(row) =>
							row &&
							typeof row === "object" &&
							("name" in row || "title" in row || "headline" in row),
					)
				}
			>
				<summary>
					Provider response {raw.endsWith("…") ? "· truncated" : ""}
				</summary>
				<pre>{pretty(raw)}</pre>
			</details>
		</section>
	);
}
export default function ToolDesk({
	workspace,
	session,
	route,
	initial = "",
	toolkit,
	research = false,
	match,
	plan,
	close,
}: Props) {
	const modal = useRef<HTMLDialogElement>(null);
	const [status, setStatus] = useState<Reply>({});
	const [goal, setGoal] = useState(initial);
	const [query, setQuery] = useState("");
	const [app, setApp] = useState("");
	const [mode, setMode] = useState(
		plan ? "plan" : research ? "research" : "find",
	);
	const [keepPlan, preserve] = useState(!!plan);
	const [matches, show] = useState<Reply>();
	const [spec, select] = useState<Reply>();
	const [args, edit] = useState("{}");
	const [review, preview] = useState<Reply>();
	const [result, finish] = useState<Reply>();
	const [summary, explain] = useState<string>();
	const [link, setLink] = useState("");
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const abort = useRef<AbortController | null>(null);
	const lock = useRef(false);
	const tool = spec?.tool;
	const linked = !!tool && status.links?.includes(tool.app);
	const canPlan = !!tool && (tool.publicTool || linked);
	const target = { app: tool?.app, slug: tool?.slug };
	async function request(body: Command) {
		abort.current?.signal.throwIfAborted();
		const r = await client.POST(
			"/api/workspaces/{workspaceId}/integrations/tools",
			{
				params: { path: { workspaceId: workspace } },
				body,
				headers: { [session.csrfHeader]: session.csrfToken },
				signal: abort.current?.signal,
			},
		);
		check(r.response);
		if (!r.data) throw Error();
		return r.data;
	}
	async function work(label: string, fn: () => Promise<void>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(label);
		setError("");
		abort.current = new AbortController();
		try {
			await fn();
		} catch (err) {
			const code = err instanceof ApiError ? err.status : 0;
			setError(
				label === "Running approved action"
					? "Outcome unconfirmed. Check the app before creating another request."
					: code === 409
						? "Check account consent, action availability and the preview."
						: code === 400
							? "Check the action’s required fields, types and JSON."
							: code === 429
								? "Rate limit reached. Try later."
								: "Could not confirm this operation. Check the provider and account.",
			);
		} finally {
			lock.current = false;
			setBusy("");
		}
	}
	async function statusCheck() {
		const r = await request({ operation: "status" });
		setStatus(r);
		return r;
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: one isolated dialog per workspace and agent
	useEffect(() => {
		const dialog = modal.current;
		dialog?.showModal();
		void work("Checking connections", async () => {
			const current = await statusCheck();
			if (match && !plan && (current.composio || current.servers?.length))
				await rank(current);
		});
		return () => {
			abort.current?.abort();
			dialog?.close();
		};
	}, []);
	function reset() {
		select(undefined);
		finish(undefined);
		explain(undefined);
		preview(undefined);
		setLink("");
		setError("");
		edit("{}");
	}
	function change(next: string) {
		reset();
		setMode(next);
		if (next === "plan") preserve(true);
		show(undefined);
		setQuery("");
		setApp("");
	}
	async function inspect(
		item: Pick<Item, "app" | "slug">,
		draft = false,
		current = status,
	) {
		reset();
		const detail = await request({
			operation: "inspect",
			app: item.app,
			slug: item.slug,
		});
		if (!detail.tool) throw Error();
		select(detail);
		const t = detail.tool;
		if (t.app === "context.dev") {
			edit(
				JSON.stringify(
					{
						query: goal,
						...(t.slug === "web-search" ? { numResults: 5 } : {}),
					},
					null,
					2,
				),
			);
			return;
		}
		if (
			draft &&
			route &&
			goal.trim() &&
			(t.publicTool || current.links?.includes(t.app))
		) {
			setBusy("Preparing arguments");
			const r = await request({
				operation: "draft",
				query: goal,
				route,
				app: t.app,
				slug: t.slug,
			});
			edit(r.arguments ?? "{}");
		}
	}
	function browse(id: string, term: string, cursor?: string) {
		void work("Finding " + (id ? "actions" : "apps"), async () => {
			const r = await request({
				operation: "browse",
				app: id,
				query: term,
				cursor,
			});
			setApp(id);
			setQuery(term);
			show(
				cursor
					? { ...r, items: [...(matches?.items ?? []), ...(r.items ?? [])] }
					: r,
			);
		});
	}
	function find() {
		if (mode === "browse" || mode.startsWith("mcp.")) {
			browse(app, query);
			return;
		}
		void work("Ranking tools", () => rank(status));
	}
	async function rank(current: Reply) {
		setBusy("Ranking tools");
		const r = await request({
			operation: "search",
			query: goal,
			app: goal === initial ? toolkit : undefined,
		});
		show(r);
		if (r.items?.length) await inspect(r.items[0], true, current);
		else
			setError(
				"No close action found. Try Browse apps or describe the action more specifically.",
			);
	}
	return (
		<dialog
			className="tool-desk"
			ref={modal}
			aria-label="Tool library"
			onCancel={close}
		>
			<header>
				<div>
					<small>Zincc / {route ?? "Workspace"}</small>
					<h2>
						{research
							? "Research sources"
							: mode === "plan"
								? "Plan actions"
								: "Tool library"}
					</h2>
				</div>
				<button type="button" onClick={close}>
					Close
				</button>
			</header>
			<fieldset disabled={!!busy}>
				{!spec && (
					<>
						<nav>
							{(research
								? [["research", "Context.dev MCP"]]
								: [
										["find", "Match a task"],
										...(route ? [["plan", "Plan actions"]] : []),
										["browse", "Browse apps"],
										...(status.servers ?? []).map((id) => [id, id]),
										["research", "Context.dev MCP"],
										["links", "Activity"],
									]
							).map(([id, name]) => (
								<button
									type="button"
									key={id}
									aria-pressed={mode === id}
									onClick={() => {
										change(id);
										if (id === "browse") browse("", "");
										if (id.startsWith("mcp.")) browse(id, "");
										if (id === "links")
											void work("Refreshing", async () => {
												await statusCheck();
											});
									}}
								>
									{name}
								</button>
							))}
						</nav>
						{mode === "plan" ? null : mode === "links" ? (
							<>
								<h3>Account links & pending consent</h3>
								{!status.links?.length && (
									<p>No catalog accounts linked yet.</p>
								)}
								{status.links?.map((id) => (
									<article key={id}>
										<strong>{id}</strong>
										<button
											type="button"
											onClick={() => {
												if (
													confirm(
														"Disconnect this catalog session for " + id + "?",
													)
												)
													void work("Disconnecting", async () => {
														await request({ operation: "unlink", app: id });
														await statusCheck();
													});
											}}
										>
											Disconnect
										</button>
									</article>
								))}
								<h3>Recent calls</h3>
								{!status.recent?.length && <p>No submitted calls.</p>}
								{status.recent?.map((r, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: immutable audit snapshot with repeated actions
									<article key={r.slug + i}>
										{r.slug} ·{" "}
										{r.state === "submitted"
											? "Submitted · verify in app"
											: r.state}
									</article>
								))}
							</>
						) : mode === "research" ? (
							<>
								<label>
									Research question
									<input
										value={goal}
										maxLength={300}
										onChange={(e) => setGoal(e.target.value)}
									/>
								</label>
								<p>
									Choose a research source. Review the query before sending it
									to Context.dev. Account credits may apply.
								</p>
								<div className="catalog-grid">
									{researchTools.map((slug) => (
										<button
											key={slug}
											type="button"
											disabled={!status.context}
											onClick={() =>
												void work("Reading MCP schema", () =>
													inspect({ app: "context.dev", slug }),
												)
											}
										>
											{slug.replaceAll("-", " ")}
										</button>
									))}
								</div>
								{!busy && !status.context && (
									<p>Context.dev is disabled in this profile.</p>
								)}
							</>
						) : (
							<>
								{app && !mode.startsWith("mcp.") && (
									<button type="button" onClick={() => browse("", "")}>
										← All apps · {app}
									</button>
								)}
								<label>
									{mode === "find"
										? "What should the agent do?"
										: app
											? "Filter actions"
											: "Search apps"}
									<input
										maxLength={mode === "find" ? 2000 : 120}
										value={mode === "find" ? goal : query}
										placeholder={
											mode === "find"
												? "Find my project pages in Notion"
												: app
													? "Create a page"
													: "Notion, Linear, Google Sheets…"
										}
										onChange={(e) => {
											show(undefined);
											if (mode === "find") setGoal(e.target.value);
											else setQuery(e.target.value);
										}}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												find();
											}
										}}
									/>
								</label>
								{mode === "find" && (
									<p>
										Composio ranks the request.{" "}
										{route
											? "The top available action can send your task and one schema to " +
												route +
												" to draft inputs. "
											: ""}
										You review the exact call.
									</p>
								)}
								<button
									className="primary"
									type="button"
									disabled={
										(!status.composio && !mode.startsWith("mcp.")) ||
										(mode === "find" && !goal.trim())
									}
									onClick={find}
								>
									{mode === "find" ? "Find best action" : "Search"}
								</button>
								{!busy && !status.composio && !mode.startsWith("mcp.") && (
									<p>Composio is disabled in this profile.</p>
								)}
								{matches && (
									<>
										<h3>
											{matches.items?.length ?? 0} shown · {matches.total}{" "}
											matches
										</h3>
										<div className="catalog-grid">
											{matches.items?.map((item) => (
												<button
													key={item.app + item.slug}
													type="button"
													onClick={() =>
														item.slug
															? void work("Reading tool schema", () =>
																	inspect(item),
																)
															: browse(item.app, "")
													}
												>
													<small>
														{item.app}
														{status.links?.includes(item.app)
															? " · link saved"
															: ""}
													</small>
													<strong>{item.name || item.slug}</strong>
													<span>{item.description}</span>
												</button>
											))}
										</div>
										{matches.cursor && (
											<button
												type="button"
												onClick={() => browse(app, query, matches.cursor)}
											>
												Load more
											</button>
										)}
									</>
								)}
							</>
						)}
					</>
				)}
				{tool && (
					<>
						<button type="button" onClick={reset}>
							← {matches ? "Other matches" : "Back"}
						</button>
						<h3>{tool.name || tool.slug}</h3>
						<small>
							{tool.app} · {tool.slug}
							{spec?.version && " · " + spec.version}
						</small>
						<p>{tool.description}</p>
						{result ? (
							<>
								<Results reply={result} />
								{route &&
									(summary !== undefined ? (
										<AnswerText text={summary} complete />
									) : (
										<details>
											<summary>Explain this result</summary>
											<label>
												Excerpt for {route}
												<textarea
													rows={5}
													maxLength={8000}
													value={args}
													onChange={(e) => edit(e.target.value)}
												/>
											</label>
											<p>
												Remove sensitive fields. Only this excerpt goes to the
												model. One attempt within 30 minutes of preview.
											</p>
											<button
												type="button"
												disabled={!args.trim()}
												onClick={() =>
													void work("Explaining", async () => {
														try {
															const r = await request({
																operation: "explain",
																ticket: result.receipt,
																route,
																arguments: args,
															});
															explain(r.result);
														} catch {
															explain("Explanation unavailable.");
														}
													})
												}
											>
												Send excerpt
											</button>
										</details>
									))}
							</>
						) : review ? (
							<section>
								<h3>Review this call</h3>
								<p>
									{tool.publicTool
										? tool.app.startsWith("mcp.")
											? tool.app
											: "Hosted tool"
										: "Linked " + tool.app + " account"}{" "}
									· {review.action}
								</p>
								<pre>{review.arguments}</pre>
								<p>
									This may change external data or consume credits. Approval
									expires in five minutes.
								</p>
								<button type="button" onClick={() => preview(undefined)}>
									Edit inputs
								</button>
								<button
									type="button"
									className="primary"
									onClick={() =>
										void work("Running approved action", async () => {
											preview(undefined);
											const r = await request({
												...target,
												operation: "execute",
												ticket: review.ticket,
												arguments: review.arguments,
											});
											edit(r.result?.slice(0, 8000) ?? "");
											finish(r);
										})
									}
								>
									Approve and run once
								</button>
							</section>
						) : (
							<>
								{!canPlan ? (
									<>
										<p>
											Connect a dedicated account for this app. This grant is
											separate from existing connections and can include broader
											permissions.
										</p>
										{link ? (
											<a href={link} target="_blank" rel="noreferrer">
												Continue authorization ↗
											</a>
										) : (
											<button
												type="button"
												onClick={() =>
													void work("Starting authorization", async () => {
														const r = await request({
															operation: "connect",
															app: tool.app,
														});
														setLink(r.url ?? "");
													})
												}
											>
												Connect {tool.app}
											</button>
										)}
										{link && (
											<button
												type="button"
												onClick={() =>
													void work("Checking link", async () => {
														await request({
															operation: "verify",
															app: tool.app,
														});
														await statusCheck();
													})
												}
											>
												I completed consent
											</button>
										)}
									</>
								) : (
									<>
										{route && tool.app !== "context.dev" && (
											<>
												<label>
													Task for {route}
													<input
														value={goal}
														maxLength={2000}
														onChange={(e) => setGoal(e.target.value)}
													/>
												</label>
												<button
													type="button"
													disabled={!goal.trim()}
													onClick={() =>
														void work("Preparing arguments", () =>
															inspect(tool, true),
														)
													}
												>
													Draft inputs with agent
												</button>
											</>
										)}
										<details>
											<summary>Input schema</summary>
											<pre>{JSON.stringify(spec?.schema, null, 2)}</pre>
										</details>
										<Arguments schema={spec?.schema} args={args} edit={edit} />
										<details>
											<summary>Advanced inputs</summary>
											<label>
												Action inputs · JSON
												<textarea
													rows={6}
													value={args}
													maxLength={16000}
													onChange={(e) => edit(e.target.value)}
												/>
											</label>
										</details>
										<small>
											Keep passwords and keys out of inputs. Explain results
											only after review.
										</small>
										<button
											type="button"
											className="primary"
											onClick={() =>
												void work("Checking inputs and account", async () =>
													preview(
														await request({
															...target,
															operation: "preview",
															arguments: args,
														}),
													),
												)
											}
										>
											Review call
										</button>
									</>
								)}
							</>
						)}
					</>
				)}
				{route && keepPlan && (
					<div hidden={mode !== "plan" || !!spec}>
						<Suspense fallback="Opening planner…">
							<ActionPlan
								route={route}
								initial={goal}
								request={request}
								work={work}
								status={status}
							/>
						</Suspense>
					</div>
				)}
			</fieldset>
			{busy && <p role="status">{busy}…</p>}
			{error && <p role="alert">{error}</p>}
		</dialog>
	);
}
