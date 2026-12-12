import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	ArrowLeft,
	ArrowUp,
	ArrowUpRight,
	Check,
	ChevronDown,
	Search,
	SlidersHorizontal,
} from "lucide-react";
import { check, client, type Session } from "./client";
import type { components } from "./generated/api";
import type { AgentDestination } from "./WorkspaceHome";
import { needsDecision, RunAnswer, stateLabels } from "./RunAnswer";
import { RunTimeline } from "./RunTimeline";
import { useDiscoveredApps } from "./DiscoveredApps";
import "./agent-inbox.css";
import { ToolLauncher } from "./ToolLauncher";
import { ReviewAnswer, Recall } from "./AgentInsights";

type Inbox = components["schemas"]["AgentInbox"];
type Agent = Inbox["agents"][number];
type Draft = { goal: string; mode: string; version: number; attempt?: string };
export type InboxDrafts = Record<string, Draft>;
type Props = {
	workspace: string;
	session: Session;
	drafts: InboxDrafts;
	setDrafts: React.Dispatch<React.SetStateAction<InboxDrafts>>;
	autoRoute?: boolean;
	manageApps?: () => void;
	open: (target?: AgentDestination) => void;
};

function Avatar({ agent }: { agent: Agent }) {
	const tone =
		[...agent.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5;
	return <span aria-hidden="true" className="agent-face" data-tone={tone} />;
}

function sentAt(value?: string | null) {
	if (!value) return null;
	const date = new Date(value);
	const today = date.toDateString() === new Date().toDateString();
	return (
		<time dateTime={value} title={date.toLocaleString()}>
			{new Intl.DateTimeFormat(
				undefined,
				today
					? { hour: "numeric", minute: "2-digit" }
					: { day: "numeric", month: "short" },
			).format(date)}
		</time>
	);
}

function useInbox(workspaceId: string, agentId: string, revision: number) {
	const [inbox, setInbox] = useState<Inbox>();
	const [failed, setFailed] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a send or retry requests an immediate fresh snapshot.
	useEffect(() => {
		const ctl = new AbortController();
		let current = agentId;
		let timer: ReturnType<typeof setTimeout>;
		let pending = false;
		setFailed(false);
		async function read() {
			clearTimeout(timer);
			if (document.hidden || pending || ctl.signal.aborted) return;
			pending = true;
			let delay = 15000;
			try {
				const result = await client.GET(
					"/api/workspaces/{workspaceId}/agents/inbox",
					{
						params: {
							path: { workspaceId },
							query: { agentId: current || undefined },
						},
						signal: ctl.signal,
					},
				);
				if (ctl.signal.aborted) return;
				check(result.response);
				const data = result.data;
				if (
					!data ||
					(current && data.selected !== current) ||
					data.runs.some((r) => r.agentId !== data.selected)
				)
					throw Error();
				current = data.selected ?? "";
				if (
					data.runs.some((r) =>
						["queued", "running", "approved", "dispatching"].includes(r.state),
					)
				)
					delay = 2000;
				setInbox(data);
				setFailed(false);
			} catch {
				if (!ctl.signal.aborted) {
					setInbox(undefined);
					setFailed(true);
				}
			} finally {
				pending = false;
				if (!ctl.signal.aborted && !document.hidden)
					timer = setTimeout(read, delay);
			}
		}
		void read();
		document.addEventListener("visibilitychange", read);
		return () => {
			ctl.abort();
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", read);
		};
	}, [workspaceId, agentId, revision]);
	return { inbox, failed };
}

export default function AgentInbox({
	workspace,
	session,
	manageApps,
	autoRoute,
	open,
	drafts,
	setDrafts,
}: Props) {
	const [selected, select] = useState("");
	const [reading, setReading] = useState(false);
	const [query, setQuery] = useState("");
	const [reviews, setReviews] = useState(false);
	const [revision, reload] = useState(0);
	const { inbox, failed } = useInbox(workspace, selected, revision);
	const [sending, setSending] = useState(false);
	const [error, setError] = useState("");
	const pending = useRef(false);
	const log = useRef<HTMLDivElement>(null);
	const editor = useRef<HTMLTextAreaElement>(null);
	const follow = useRef(true);
	const id = selected || inbox?.selected;
	const agent = inbox?.agents.find((a) => a.id === id);
	const reviewId = agent?.reviewId;
	const loaded = !!agent && inbox?.selected === id;
	const runs = loaded && inbox ? inbox.runs : [];
	const draft =
		agent &&
		(drafts[agent.id] ?? { goal: "", mode: "thread", version: agent.version });
	const apps = useDiscoveredApps(
		workspace,
		session,
		!!manageApps,
		manageApps ?? (() => {}),
		agent ? [agent.route] : [],
	);
	const [match, setMatch] = useState(false);
	const [appTarget, setAppTarget] = useState("");
	const meter =
		loaded &&
		inbox?.context &&
		(draft?.mode === "compact"
			? inbox.context.compact
			: draft?.mode === "thread"
				? inbox.context.recent
				: null);
	const active = runs.find((r) =>
		["queued", "running", "approved", "dispatching"].includes(r.state),
	);
	const waitingForTurn = runs.some(
		(r) =>
			r.version === agent?.version &&
			["thread", "compact", "fresh"].includes(r.mode) &&
			["queued", "running"].includes(r.state),
	);
	const canSubmit =
		!apps.busy &&
		(!waitingForTurn ||
			!["thread", "compact", "fresh"].includes(draft?.mode ?? "") ||
			draft?.attempt) &&
		loaded &&
		!sending &&
		draft &&
		draft.goal.trim() &&
		draft.goal.length <= 2000 &&
		(draft.attempt || draft.version === agent.version);
	useLayoutEffect(() => {
		if (
			log.current &&
			follow.current &&
			(runs.length || apps.visible || apps.busy) &&
			(reading || log.current.clientHeight)
		)
			log.current.scrollTop = log.current.scrollHeight;
	}, [reading, runs, apps.visible, apps.busy]);

	function choose(target: Agent) {
		if (apps.busy) return;
		if (target.id !== id) {
			apps.reset();
			setAppTarget("");
		}
		select(target.id);
		setReading(true);
		setError("");
		follow.current = true;
	}
	function change(target: Agent, next: Draft) {
		setDrafts((old) => ({ ...old, [target.id]: next }));
		setError("");
	}
	function quote(target: Agent, text: string) {
		const existing = drafts[target.id];
		if (existing?.attempt) return;
		const previous = existing?.goal ?? "";
		const quoted = text
			.split("\n")
			.map((line) => "> " + line)
			.join("\n");
		change(target, {
			mode: existing?.mode ?? "thread",
			version: existing?.version ?? target.version,
			goal: previous + (previous ? "\n\n" : "") + quoted + "\n\n",
		});
		choose(target);
		requestAnimationFrame(() => editor.current?.focus());
	}
	async function submit() {
		if (!agent || !draft || pending.current || !canSubmit) return;
		if (draft.mode === "catalog" || draft.mode === "plan") {
			if (manageApps) setMatch(true);
			return;
		}
		select(agent.id);
		pending.current = true;
		setSending(true);
		let mode = draft.mode;
		if (autoRoute && manageApps && mode === "thread" && !draft.attempt) {
			setAppTarget(agent.id);
			const decision = await apps.discover(draft.goal, agent.route);
			if (decision.handled) {
				if (decision.delivered) change(agent, { ...draft, goal: "" });
				pending.current = false;
				setSending(false);
				return;
			}
			if (
				decision.assistance === "analysis" &&
				inbox?.agents.some((a) => a.id !== agent.id && a.route === agent.route)
			)
				mode = "auto-team";
		}
		if (draft.mode === "apps") {
			try {
				setAppTarget(agent.id);
				follow.current = true;
				const result = await apps.discover(draft.goal, agent.route);
				if (!result.handled)
					setError(
						"No match in connected apps. Choose Tool library for more actions.",
					);
				if (result.delivered) change(agent, { ...draft, goal: "" });
			} finally {
				pending.current = false;
				setSending(false);
			}
			return;
		}
		const attempt = draft.attempt ?? crypto.randomUUID();
		change(agent, { ...draft, mode, attempt });
		try {
			const response = await client.POST(
				"/api/workspaces/{workspaceId}/agents/{id}/runs",
				{
					params: { path: { workspaceId: workspace, id: agent.id } },
					headers: { [session.csrfHeader]: session.csrfToken },
					body: {
						requestId: attempt,
						expectedVersion: draft.version,
						goal: draft.goal,
						mode,
					},
				},
			);
			if (response.response.status === 409) {
				change(agent, { ...draft, attempt: undefined });
				setError(
					draft.mode === "auto-team"
						? "A team needs another agent you own on this route and a free team slot. Check agent versions."
						: "Check the agent version or wait for the current turn to finish.",
				);
			} else if (response.response.status === 429) {
				change(agent, { ...draft, attempt: undefined });
				setError("The workspace has reached its daily run limit.");
			} else if ([400, 401, 403, 404].includes(response.response.status)) {
				change(agent, { ...draft, attempt: undefined });
				setError("Task rejected. Check your input and access to this agent.");
			} else {
				check(response.response);
				if (response.data?.id !== attempt) throw Error();
				setDrafts((all) => {
					if (all[agent.id]?.attempt !== attempt) return all;
					const next = { ...all };
					delete next[agent.id];
					return next;
				});
				follow.current = true;
			}
		} catch {
			setError(
				"Delivery is uncertain. Retry with the same request ID to check this task.",
			);
		} finally {
			pending.current = false;
			setSending(false);
			reload((v) => v + 1);
		}
	}
	if (failed)
		return (
			<div className="panel" role="alert">
				Couldn’t open this inbox.
				<button
					type="button"
					onClick={() => {
						select("");
						reload((v) => v + 1);
					}}
				>
					Reload agents
				</button>
			</div>
		);
	if (!inbox) return <p role="status">Loading agent conversations…</p>;
	if (!inbox.agents.length)
		return (
			<div className="panel">
				<h2>Start your first agent conversation</h2>
				<button type="button" onClick={() => open()}>
					Create an agent
				</button>
			</div>
		);
	const matches = inbox.agents.filter(
		(a) =>
			(!reviews || a.reviewId) &&
			(a.name + " " + (a.preview ?? ""))
				.toLocaleLowerCase()
				.includes(query.trim().toLocaleLowerCase()),
	);
	return (
		<div className="agent-inbox" data-reading={reading}>
			<aside aria-label="Agent conversations">
				<label className="inbox-search">
					<Search size={16} />
					<input
						type="search"
						aria-label="Find an agent or task"
						placeholder="Find an agent or task"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</label>
				<div className="inbox-filters">
					<button
						type="button"
						aria-pressed={!reviews}
						onClick={() => setReviews(false)}
					>
						All agents
					</button>
					<button
						type="button"
						aria-pressed={reviews}
						onClick={() => setReviews(true)}
					>
						Needs review · {inbox.agents.filter((a) => a.reviewId).length}
					</button>
				</div>
				<nav aria-label="Open agent conversation">
					{matches.map((a) => (
						<button
							type="button"
							key={a.id}
							disabled={sending}
							aria-current={id === a.id ? "true" : undefined}
							onClick={() => choose(a)}
						>
							<Avatar agent={a} />
							<strong>{a.name}</strong>
							{sentAt(a.createdAt)}
							<small>{a.preview || "Start a conversation"}</small>
							{(a.reviewId || drafts[a.id]?.goal || a.state) && (
								<span data-review={!!a.reviewId}>
									{a.reviewId
										? "Needs review"
										: drafts[a.id]?.goal
											? "Draft"
											: (stateLabels[a.state ?? ""] ?? a.state)}
								</span>
							)}
						</button>
					))}
					{!matches.length && <p>No matching agents.</p>}
				</nav>
				<button type="button" onClick={() => open()}>
					<SlidersHorizontal size={15} /> Manage agents
				</button>
			</aside>
			{agent && draft && (
				<section aria-label="Agent conversation" className="agent-dialogue">
					<header>
						<button
							className="inbox-back"
							type="button"
							aria-label="Back to agents"
							onClick={() => setReading(false)}
						>
							<ArrowLeft size={18} />
						</button>
						<Avatar agent={agent} />
						<div>
							<h2>{agent.name}</h2>
							<small>
								{agent.route} · v{agent.version}
							</small>
						</div>
						{manageApps && (
							<ToolLauncher
								key={agent.id}
								workspace={workspace}
								session={session}
								route={agent.route}
								initial={draft.goal}
								match={match}
								plan={match && draft.mode === "plan"}
								onClose={() => setMatch(false)}
							/>
						)}
						<button type="button" onClick={() => open({ agent })}>
							Settings <ArrowUpRight size={14} />
						</button>
					</header>
					{reviewId && (
						<button
							className="review-strip"
							type="button"
							onClick={() => open({ run: reviewId })}
						>
							Review pending action <ArrowUpRight size={16} />
						</button>
					)}
					<div
						className="agent-log"
						ref={log}
						onScroll={(e) => {
							const el = e.currentTarget;
							follow.current =
								el.scrollHeight - el.scrollTop - el.clientHeight < 70;
						}}
					>
						{!loaded ? (
							<p role="status">Opening conversation…</p>
						) : !runs.length ? (
							<p>Give {agent.name} a task to get started.</p>
						) : null}
						{runs.length === 20 && <small>Showing the latest 20 tasks</small>}
						{runs
							.slice()
							.reverse()
							.map((run) => (
								<article key={run.id}>
									<div className="user-message">{run.goal}</div>
									<header>
										<Avatar agent={agent} />
										<strong>{agent.name}</strong>
										<small>v{run.version}</small>
										{sentAt(run.createdAt)}
									</header>
									<div className="agent-response">
										<div
											role="status"
											className="run-state"
											data-state={run.state}
										>
											{run.state === "completed" && <Check size={13} />}
											{stateLabels[run.state] ?? run.state} · {run.steps}{" "}
											{run.steps === 1 ? "step" : "steps"}
										</div>
										{run.traceAvailable && (
											<RunTimeline
												workspace={workspace}
												run={run.id}
												live={active?.id === run.id}
											/>
										)}
										<RunAnswer run={run} />
										{run.state === "completed" && (
											<ReviewAnswer
												workspace={workspace}
												session={session}
												run={run}
											/>
										)}
										{run.mode === "recall" && run.state === "completed" && (
											<button
												type="button"
												onClick={() => open({ memory: run.goal })}
											>
												Open current sources <ArrowUpRight size={15} />
											</button>
										)}
										{run.receipt && <p>Provider receipt: {run.receipt}</p>}
										{needsDecision(run) && (
											<button
												type="button"
												onClick={() => open({ run: run.id })}
											>
												{run.title || "Open decision"}{" "}
												<ArrowUpRight size={15} />
											</button>
										)}
										{run.outcome && run.state === "completed" && (
											<div className="quote-actions">
												<button
													type="button"
													disabled={sending || !!draft.attempt}
													onClick={() => quote(agent, run.outcome)}
												>
													Quote reply
												</button>
												{inbox.agents.length > 1 && (
													<label>
														Pass to <ChevronDown size={13} />
														<select
															aria-label="Prepare handoff to another agent"
															value=""
															disabled={sending}
															onChange={(e) => {
																const target = inbox.agents.find(
																	(a) => a.id === e.target.value,
																);
																if (target) quote(target, run.outcome);
															}}
														>
															<option value="" disabled>
																Choose recipient
															</option>
															{inbox.agents
																.filter((a) => a.id !== agent.id)
																.map((a) => (
																	<option
																		key={a.id}
																		value={a.id}
																		disabled={!!drafts[a.id]?.attempt}
																	>
																		{a.name} · {a.route}
																	</option>
																))}
														</select>
													</label>
												)}
											</div>
										)}
									</div>
								</article>
							))}
						{appTarget === agent.id && apps.output}
					</div>
					<Recall
						session={session}
						key={agent.id}
						workspace={workspace}
						goal={draft.goal}
						disabled={sending || !!draft.attempt}
						insert={(fact) =>
							change(agent, {
								...draft,
								mode: "model",
								goal: draft.goal + "\n\nSaved reference: " + fact,
							})
						}
					/>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							void submit();
						}}
					>
						{error && <p role="alert">{error}</p>}
						{!draft.attempt && draft.version !== agent.version && (
							<button
								type="button"
								onClick={() =>
									change(agent, { ...draft, version: agent.version })
								}
							>
								Use updated agent v{agent.version} · {agent.route}
							</button>
						)}
						<textarea
							aria-label="Message agent"
							ref={editor}
							rows={2}
							placeholder={"Message " + agent.name + "…"}
							value={draft.goal}
							disabled={sending || !!draft.attempt}
							onChange={(e) =>
								change(agent, { ...draft, goal: e.target.value })
							}
							onKeyDown={(e) => {
								if (
									e.key === "Enter" &&
									!e.shiftKey &&
									!e.nativeEvent.isComposing
								) {
									e.preventDefault();
									e.currentTarget.form?.requestSubmit();
								}
							}}
						/>
						<footer>
							<select
								aria-label="Agent task mode"
								value={draft.mode}
								disabled={sending || !!draft.attempt}
								onChange={(e) =>
									change(agent, { ...draft, mode: e.target.value })
								}
							>
								<option value="thread">Conversation</option>
								<option value="compact">Compact context</option>
								<option value="fresh">Start fresh</option>
								<option value="model">One-off task</option>
								<option value="auto-team">Auto team</option>
								{manageApps && <option value="apps">Connected apps</option>}
								{manageApps && <option value="catalog">Tool library</option>}
								{manageApps && <option value="plan">Plan actions</option>}
								<option value="list">List tasks</option>
								<option value="recall">Recall memory locally</option>
							</select>
							{draft.goal.length > 2000 ? (
								<small>Shorten by {draft.goal.length - 2000}</small>
							) : meter ? (
								<details className="thread-meter">
									<summary>
										<meter
											aria-label="Conversation history budget"
											value={meter.characters}
											max={meter.limit}
										/>
										{meter.turns} {meter.turns === 1 ? "turn" : "turns"} ·{" "}
										{Math.ceil((meter.characters / meter.limit) * 100)}%{" "}
										{meter.trimmed ? " · Trimmed" : ""}
									</summary>
									<p>
										{meter.characters.toLocaleString()} /{" "}
										{meter.limit.toLocaleString()} characters for history on{" "}
										{agent.route}. Only completed conversation turns from this
										version without tool results. Older turns drop
										automatically.
									</p>
									<button
										type="button"
										disabled={sending || !!draft.attempt}
										onClick={() =>
											change(agent, {
												...draft,
												mode: draft.mode === "thread" ? "compact" : "thread",
											})
										}
									>
										{draft.mode === "thread"
											? "Compact next turn"
											: "Use full history budget"}
									</button>
								</details>
							) : null}
							<button type="submit" disabled={!canSubmit}>
								{sending
									? "Sending…"
									: draft.attempt
										? "Retry"
										: draft.mode === "apps"
											? "Run with apps"
											: draft.mode === "plan"
												? "Open plan"
												: draft.mode === "catalog"
													? "Find action"
													: "Send"}
								<ArrowUp size={15} />
							</button>
						</footer>
						{autoRoute && draft.mode === "thread" && (
							<small>
								Automatic routing · public searches use live sources. Complex
								tasks can involve your other agents on this route.
							</small>
						)}
						{draft.mode === "plan" && (
							<small>Review a multi-app plan before sending any calls.</small>
						)}
						{draft.mode === "catalog" && (
							<small>
								Composio ranks your request. {agent.route} can draft inputs. You
								approve each call.
							</small>
						)}
						{draft.mode === "auto-team" && (
							<small>
								Up to three of your agents on {agent.route} review only this
								message. {agent.name} combines their answers. Up to four runs,
								no tools.
							</small>
						)}
						{draft.mode === "fresh" && (
							<small>
								Sending starts a new context. Earlier replies stay visible.
							</small>
						)}
						{waitingForTurn && (
							<small>
								Waiting for the current reply before continuing this
								conversation.
							</small>
						)}
						{draft.mode === "apps" && (
							<div className="app-prompts">
								<small>
									Only this request goes to app discovery on {agent.route}.
									Results stay out of history.
								</small>
								{[
									"Open pull requests",
									"Recent commits",
									"Open issues",
									"Check Gmail, Slack and Calendar",
								].map((goal) => (
									<button
										key={goal}
										disabled={sending || apps.busy}
										type="button"
										onClick={() => change(agent, { ...draft, goal })}
									>
										{goal}
									</button>
								))}
								<button
									type="button"
									disabled={sending || apps.busy}
									onClick={manageApps}
								>
									Manage apps
								</button>
							</div>
						)}
					</form>
				</section>
			)}
		</div>
	);
}
