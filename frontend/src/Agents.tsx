import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Plus } from "lucide-react";
import { notifyTurn } from "./DeviceClient";
import { AgentMemory } from "./AgentMemory";
import { AnswerText } from "./AnswerText";
import { VersionHistory } from "./VersionHistory";
import { EnginePicker } from "./EnginePicker";
import type { AgentDestination } from "./WorkspaceHome";
import { client, check, type Session } from "./client";
import type { components } from "./generated/api";
const base = "/api/workspaces/{workspaceId}/agents" as const;
type View = components["schemas"]["AgentView"];
type Props = {
	workspace: string;
	session: Session;
	refresh: () => void;
	initialGoal?: string;
	destination?: AgentDestination;
};
type Run = View["runs"][number];
function RunAnswer({ run }: { run: Run }) {
	let tasks: string[] | undefined;
	if (run.lastStep === "list" && run.observation) {
		try {
			const value: unknown = JSON.parse(run.observation);
			if (Array.isArray(value) && value.every((v) => typeof v === "string"))
				tasks = value;
		} catch {
			/* Older observations can contain plain text. */
		}
	}
	const listIsAnswer =
		tasks &&
		run.mode === "list" &&
		run.state === "completed" &&
		run.outcome === "Task list: " + run.observation;
	return (
		<>
			{run.lastStep && (
				<details className="step-detail" open={listIsAnswer || undefined}>
					<summary>
						{run.lastStep === "list"
							? "Read task list"
							: "Latest tool step · " + run.lastStep}
					</summary>
					{tasks ? (
						tasks.length ? (
							<ul>
								{tasks.map((title, index) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: equal task titles can occur in one fixed observation.
									<li key={index}>{title}</li>
								))}
							</ul>
						) : (
							<p>No tasks returned.</p>
						)
					) : run.observation ? (
						<pre>{run.observation}</pre>
					) : (
						<p>No observation recorded.</p>
					)}
				</details>
			)}
			{run.outcome && !listIsAnswer && (
				<AnswerText text={run.outcome} complete={run.state === "completed"} />
			)}
		</>
	);
}
function needsDecision(run: Run) {
	return run.state === "waiting" || (run.state === "unknown" && !!run.digest);
}
const stateLabels: Record<string, string> = {
	waiting: "Awaiting review",
	unknown: "Delivery unconfirmed",
	running: "In progress",
	approved: "Approved",
	completed: "Completed",
	cancelled: "Cancelled",
	queued: "Queued",
	failed: "Failed",
};
export function Agents({
	workspace,
	session,
	refresh,
	initialGoal = "",
	destination,
}: Props) {
	const [view, setView] = useState<View>();
	const [id, select] = useState(
		destination && "agent" in destination ? destination.agent.id : "",
	);
	const [selectedVersion, setSelectedVersion] = useState(
		destination && "agent" in destination ? destination.agent.version : 0,
	);
	const [creating, setCreating] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [mode, setMode] = useState("model");
	const [checks, setChecks] = useState<Record<string, string>>({});
	const [reviewers, setReviewers] = useState<string[]>([]);
	const [memoryQuery, openMemory] = useState<string | null>(null);
	const [goal, setGoal] = useState(initialGoal);
	const [startedRun, setStartedRun] = useState("");
	const [activity, setActivity] = useState("all");
	const [runOwner, setRunOwner] = useState("");
	const [selectedRun, setSelectedRun] = useState(
		destination && "run" in destination ? destination.run : "",
	);
	const priorReviews = useRef<Set<string> | null>(null);
	const issued = useRef(0);
	const displayed = useRef(0);
	const attempt = useRef("");
	const alive = useRef(true);
	const awaitingJump = useRef(
		destination && "run" in destination ? destination.run : "",
	);
	useEffect(() => {
		if (!view || !awaitingJump.current) return;
		const row = document.getElementById("run-" + awaitingJump.current);
		awaitingJump.current = "";
		if (row) {
			row.focus();
			row.scrollIntoView({ block: "center" });
		} else
			setError(
				"This request has moved out of recent activity. Check the current review list.",
			);
	}, [view]);
	const load = useCallback(
		async (signal?: AbortSignal) => {
			const requestNumber = ++issued.current;
			const result = await client.GET(base, {
				params: { path: { workspaceId: workspace } },
				signal,
			});
			if (result.response.status === 401 || result.response.status === 404) {
				if (!signal?.aborted) refresh();
				return;
			}
			check(result.response);
			if (!result.data) throw Error("Empty workspace");
			if (
				alive.current &&
				!signal?.aborted &&
				requestNumber >= displayed.current
			) {
				displayed.current = requestNumber;
				const reviews = new Set(
					result.data.runs.filter(needsDecision).map((run) => run.id),
				);
				const previous = priorReviews.current;
				if (previous && [...reviews].some((id) => !previous.has(id)))
					notifyTurn(session, true);
				priorReviews.current = reviews;
				setSelectedRun((current) => current || result.data?.runs[0]?.id || "");
				setView(result.data);
			}
		},
		[workspace, refresh, session],
	);
	useEffect(() => {
		alive.current = true;
		const ctl = new AbortController();
		let timer: ReturnType<typeof setTimeout>;
		async function poll() {
			try {
				await load(ctl.signal);
			} catch {
				if (!ctl.signal.aborted) setError("Couldn’t load agents.");
			}
			if (!ctl.signal.aborted) timer = setTimeout(poll, 2000);
		}
		void poll();
		return () => {
			alive.current = false;
			ctl.abort();
			clearTimeout(timer);
		};
	}, [load]);
	async function act(fn: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await fn();
			await load();
		} catch {
			if (alive.current)
				setError(
					"Couldn’t confirm this change. Review the latest state and permissions before retrying.",
				);
		} finally {
			if (alive.current) setBusy(false);
		}
	}
	if (!view) return <p role="status">{error || "Loading agents…"}</p>;
	const agent = view.agents.find((a) => a.id === id);
	const limit = mode === "create" ? 250 : 2000;
	const path = { workspaceId: workspace };
	const headers = { [session.csrfHeader]: session.csrfToken };
	const pending = view.runs.filter(needsDecision);
	const visibleRuns = view.runs.filter(
		(r) =>
			(!runOwner || r.agentId === runOwner) &&
			(activity === "all" ||
				(activity === "review"
					? needsDecision(r)
					: ["queued", "approved", "running"].includes(r.state))),
	);
	const currentRun =
		visibleRuns.find((r) => r.id === selectedRun) ?? visibleRuns[0];
	function showRun(run: string) {
		setRunOwner("");
		setActivity("all");
		setSelectedRun(run);
		requestAnimationFrame(() => document.getElementById("run-" + run)?.focus());
	}
	return (
		<section className="agent-console" aria-label="Agent workspace">
			{initialGoal && !startedRun && (
				<section className="handoff" aria-label="Task from chat">
					<h3>Task from chat</h3>
					<blockquote>{initialGoal}</blockquote>
					{agent ? (
						<a href={`#agent-goal-${workspace}`}>
							Review task with {agent.name} · v{agent.version}
						</a>
					) : (
						<p>
							{view.agents.length
								? "Choose an agent to review and start this task."
								: "Create an agent to run this task. Your draft is ready."}
						</p>
					)}
				</section>
			)}
			<div className="roster-head">
				<h3>
					Your agents{" "}
					<small className="roster-count">{view.agents.length}</small>
				</h3>
				<a className="activity-jump" href="#agent-activity">
					<Activity size={14} /> Run activity
				</a>
				<button
					type="button"
					onClick={() => {
						select("");
						setCreating(true);
						setReviewers([]);
						attempt.current = "";
						requestAnimationFrame(() =>
							document.getElementById("new-agent-name")?.focus(),
						);
					}}
				>
					<Plus size={15} /> New agent
				</button>
			</div>
			<div className="agent-roster">
				{view.agents.map((a) => (
					<button
						type="button"
						key={a.id}
						aria-pressed={a.id === id}
						onClick={() => {
							select(a.id);
							setSelectedVersion(a.version);
							setCreating(false);
							setReviewers([]);
							attempt.current = "";
						}}
					>
						<span
							className="agent-icon"
							data-tone={a.id.charCodeAt(0) % 4}
							aria-hidden="true"
						>
							{Array.from(a.name.trim())[0]?.toUpperCase()}
						</span>
						<span className="agent-caption">
							<strong>{a.name}</strong>
							<small>
								{a.route || "Agent"} · v{a.version}
							</small>
						</span>
					</button>
				))}
			</div>
			<section className="decision-tray" aria-label="Needs you">
				<h3>Needs you · {pending.length}</h3>
				{pending.length === 0 && <p>No decisions waiting.</p>}
				<ul>
					{pending.map((r) => (
						<li key={r.id}>
							<a href={`#run-${r.id}`} onClick={() => showRun(r.id)}>
								{view.agents.find((a) => a.id === r.agentId)?.name ?? "Agent"} ·{" "}
								{r.mode === "team"
									? "Choose reviews"
									: r.state === "unknown"
										? "Check delivery"
										: "Review task creation"}{" "}
								· {r.title || r.goal}
							</a>
						</li>
					))}
				</ul>
			</section>
			{agent && (
				<form
					className="launch-agent"
					onSubmit={(e) => {
						e.preventDefault();
						if (agent.version !== selectedVersion) return;
						void act(async () => {
							attempt.current ||= crypto.randomUUID();
							const r =
								mode === "team"
									? await client.POST(`${base}/{id}/team`, {
											params: { path: { ...path, id: agent.id } },
											headers,
											body: {
												requestId: attempt.current,
												expectedVersion: selectedVersion,
												goal,
												reviewers,
												checks: Object.fromEntries(
													reviewers.map((id) => [id, checks[id] ?? "opinion"]),
												),
											},
										})
									: await client.POST(`${base}/{id}/runs`, {
											params: { path: { ...path, id: agent.id } },
											headers,
											body: {
												requestId: attempt.current,
												goal,
												mode,
												expectedVersion: selectedVersion,
											},
										});
							check(r.response);
							if (!r.data?.id) throw Error("Missing run receipt");
							setStartedRun(r.data.id);
							setSelectedRun(r.data.id);
							setRunOwner("");
							setActivity("all");
							attempt.current = "";
							setGoal("");
						});
					}}
				>
					<h3>Run {agent.name}</h3>
					<button
						type="button"
						onClick={() => {
							setRunOwner(agent.id);
							setActivity("all");
							document.getElementById("agent-activity")?.focus();
						}}
					>
						View this agent’s runs
					</button>
					<label>
						Run mode
						<select
							value={mode}
							onChange={(e) => {
								setMode(e.target.value);
								attempt.current = "";
							}}
						>
							<option value="team">Parallel independent reviews</option>
							<option value="recall">Recall private memory locally</option>
							<option value="model">Let the agent choose</option>
							<option value="list">List tasks</option>
							<option value="create">Create a task with approval</option>
						</select>
					</label>
					{mode === "team" && (
						<fieldset>
							<legend>Choose up to three reviewers</legend>
							{view.agents
								.filter((a) => a.id !== id)
								.map((a) => (
									<label key={a.id}>
										<input
											type="checkbox"
											checked={reviewers.includes(a.id)}
											disabled={
												!reviewers.includes(a.id) && reviewers.length >= 3
											}
											onChange={(e) => {
												setReviewers(
													e.target.checked
														? [...reviewers, a.id]
														: reviewers.filter((x) => x !== a.id),
												);
												attempt.current = "";
											}}
										/>
										{a.name}
									</label>
								))}
							{reviewers.map((id) => (
								<label key={id}>
									{view.agents.find((a) => a.id === id)?.name} review method
									<select
										value={checks[id] ?? "opinion"}
										onChange={(e) => {
											setChecks({ ...checks, [id]: e.target.value });
											attempt.current = "";
										}}
									>
										<option value="opinion">Model opinion</option>
										<option value="word-count">Local word count</option>
										<option value="checklist">
											Local unchecked-item count
										</option>
									</select>
								</label>
							))}
							<p>
								Model reviewers send the goal and their role to the selected
								model. Local checks use only the submitted text. All reviewers
								have no connector permissions.
							</p>
						</fieldset>
					)}
					<label htmlFor={`agent-goal-${workspace}`}>
						{mode === "create" ? "Task title" : "Goal"}
						<textarea
							id={`agent-goal-${workspace}`}
							value={goal}
							onChange={(e) => {
								setGoal(e.target.value);
								attempt.current = "";
							}}
							required
							maxLength={limit}
						/>
					</label>
					{goal.length > limit && (
						<p role="alert">
							Shorten this goal to {limit} characters before starting. Current
							length is {goal.length}.
						</p>
					)}
					{agent.version !== selectedVersion && (
						<p role="status">
							This agent changed. Select its current version in Your agents to
							review it before starting.
						</p>
					)}
					<button
						type="submit"
						disabled={
							busy ||
							agent.version !== selectedVersion ||
							!goal.trim() ||
							goal.length > limit ||
							(mode === "team" && !reviewers.length)
						}
					>
						Start run
					</button>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
			{startedRun && (
				<div className="run-receipt" role="status">
					<strong>Run accepted</strong>
					{view.runs.some((r) => r.id === startedRun) ? (
						<a href={`#run-${startedRun}`} onClick={() => showRun(startedRun)}>
							Open this run
						</a>
					) : (
						<span>Waiting for activity…</span>
					)}
				</div>
			)}
			<details className="agent-connection">
				<summary>
					Task connection ·{" "}
					{view.connection.active ? "Connected" : "Disconnected"}
				</summary>
				<p>
					{view.provider === "sandbox-tasks"
						? "Local task sandbox"
						: "Google Tasks"}{" "}
					· {view.connection.active ? "Connected" : "Disconnected"}
				</p>
				<button
					type="button"
					disabled={busy || (!view.available && !view.connection.active)}
					onClick={() =>
						void act(async () => {
							const r = await client.POST(`${base}/connection`, {
								params: { path },
								headers,
								body: { active: !view.connection.active },
							});
							check(r.response);
						})
					}
				>
					{view.connection.active
						? "Revoke task connection"
						: "Connect task list"}
				</button>
			</details>

			{agent && (
				<EnginePicker
					key={agent.id}
					workspace={workspace}
					agent={agent.id}
					session={session}
				/>
			)}
			{agent?.mine && (
				<VersionHistory
					key={`${agent.id}:${agent.version}`}
					agent={agent}
					workspace={workspace}
					headers={headers}
					reload={load}
				/>
			)}
			{((!agent && (creating || view.agents.length === 0)) || agent?.mine) && (
				<details key={agent?.id ?? "new"} open={!agent}>
					<summary>{agent ? "Edit definition" : "Agent definition"}</summary>
					<form
						key={agent?.version ?? 0}
						onSubmit={(e) => {
							e.preventDefault();
							const data = new FormData(e.currentTarget);
							const field = (key: string) => String(data.get(key) ?? "");
							void act(async () => {
								const key = agent?.id ?? crypto.randomUUID();
								const r = await client.POST(`${base}/{id}/versions`, {
									params: { path: { ...path, id: key } },
									headers,
									body: {
										name: field("name"),
										instructions: field("instructions"),
										route: field("route"),
										framework: field("framework") || "native",
										canRead: data.has("read"),
										canWrite: data.has("write"),
										delegateId: field("delegate") || null,
										expectedVersion: agent?.version ?? 0,
									},
								});
								check(r.response);
								select(key);
								setSelectedVersion((agent?.version ?? 0) + 1);
							});
						}}
					>
						<label>
							Agent name
							<input
								name="name"
								id={agent ? undefined : "new-agent-name"}
								defaultValue={agent?.name}
								maxLength={80}
								required
							/>
						</label>
						<label>
							Planning framework
							<select
								name="framework"
								defaultValue={agent?.framework ?? "native"}
							>
								{(view.frameworks ?? ["native"]).map((f) => (
									<option key={f}>{f}</option>
								))}
							</select>
						</label>
						<label>
							Instructions
							<textarea
								name="instructions"
								defaultValue={agent?.instructions}
								maxLength={3000}
								required
							/>
						</label>
						<label>
							Agent model
							<select name="route" defaultValue={agent?.route} required>
								{view.routes.map((r) => (
									<option key={r}>{r}</option>
								))}
							</select>
						</label>
						<label>
							<input
								type="checkbox"
								name="read"
								defaultChecked={agent?.canRead ?? true}
							/>
							Read tasks
						</label>
						<label>
							<input
								type="checkbox"
								name="write"
								defaultChecked={agent?.canWrite}
							/>
							Propose task creation
						</label>
						<label>
							Delegate principal ID (optional)
							<input name="delegate" defaultValue={agent?.delegateId ?? ""} />
						</label>
						<button type="submit" disabled={busy || !view.routes.length}>
							{agent ? "Save new version" : "Create agent"}
						</button>
					</form>
				</details>
			)}
			<section
				aria-label="Run activity"
				className="run-activity"
				id="agent-activity"
				tabIndex={-1}
			>
				<div className="roster-head">
					<h3>Run activity</h3>
					<label className="activity-filter">
						Agent
						<select
							value={runOwner}
							onChange={(e) => setRunOwner(e.target.value)}
						>
							<option value="">All agents</option>
							{view.agents.map((a) => (
								<option value={a.id} key={a.id}>
									{a.name}
								</option>
							))}
						</select>
					</label>
					<label className="activity-filter">
						Show activity
						<select
							value={activity}
							onChange={(e) => setActivity(e.target.value)}
						>
							<option value="all">All runs</option>
							<option value="review">Needs review</option>
							<option value="active">In progress</option>
						</select>
					</label>
				</div>
				{visibleRuns.length === 0 && (
					<p>
						{view.runs.length
							? "No runs match this filter."
							: "Your first agent run will appear here."}
					</p>
				)}
				<div className="run-reader">
					{visibleRuns.length > 1 && (
						<nav aria-label="Choose a run" className="run-index">
							{visibleRuns.map((run) => (
								<button
									key={run.id}
									type="button"
									aria-current={run.id === currentRun?.id ? "true" : undefined}
									onClick={() => setSelectedRun(run.id)}
								>
									<strong>{run.goal}</strong>
									<small>{stateLabels[run.state] ?? run.state}</small>
								</button>
							))}
						</nav>
					)}
					{currentRun && (
						<article
							key={currentRun.id}
							id={`run-${currentRun.id}`}
							tabIndex={-1}
							className="exchange"
						>
							<div className="run-heading">
								<span className="run-state" data-state={currentRun.state}>
									{stateLabels[currentRun.state] ?? currentRun.state}
								</span>
								<small>
									{view.agents.find((a) => a.id === currentRun.agentId)?.name ??
										"Agent"}{" "}
									· v{currentRun.version} · {currentRun.steps}{" "}
									{currentRun.steps === 1 ? "step" : "steps"}
								</small>
							</div>
							<h4>{currentRun.goal}</h4>
							<RunAnswer run={currentRun} />
							{currentRun.state === "unknown" && (
								<p>
									Check the provider receipt before attempting this action
									again.
								</p>
							)}
							{currentRun.mode === "recall" &&
								currentRun.state === "completed" && (
									<button
										type="button"
										onClick={() => openMemory(currentRun.goal)}
									>
										Open current sources
									</button>
								)}
							{currentRun.mode === "team" && (
								<ol>
									{view.teamMembers
										?.filter((m) => m.parentId === currentRun.id)
										.map((m) => (
											<li key={m.childId}>
												{view.agents.find((a) => a.id === m.agentId)?.name ??
													"Reviewer"}{" "}
												· {m.state} {m.outcome}
												{currentRun.state === "waiting" && (
													<button
														type="button"
														disabled={busy}
														onClick={() =>
															void act(async () => {
																check(
																	(
																		await client.POST(
																			`${base}/runs/{id}/decision`,
																			{
																				params: {
																					path: { ...path, id: currentRun.id },
																				},
																				headers,
																				body: {
																					operation: "select",
																					digest: m.childId,
																				},
																			},
																		)
																	).response,
																);
															})
														}
													>
														Keep this review
													</button>
												)}
											</li>
										))}
								</ol>
							)}
							{currentRun.mode === "team" && currentRun.state === "waiting" && (
								<button
									type="button"
									disabled={busy}
									onClick={() =>
										void act(async () => {
											check(
												(
													await client.POST(`${base}/runs/{id}/decision`, {
														params: { path: { ...path, id: currentRun.id } },
														headers,
														body: { operation: "select", digest: "all" },
													})
												).response,
											);
										})
									}
								>
									Keep all attributed reviews
								</button>
							)}
							{currentRun.title && (
								<p>
									Task title: {currentRun.title} · List: {currentRun.resource}
								</p>
							)}
							{currentRun.receipt && (
								<p>Provider receipt: {currentRun.receipt}</p>
							)}
							{(currentRun.state === "waiting"
								? currentRun.mode === "team"
									? ["cancel"]
									: ["approve", "cancel"]
								: currentRun.state === "unknown"
									? currentRun.digest
										? ["reconcile"]
										: []
									: ["queued", "running", "approved"].includes(currentRun.state)
										? ["cancel"]
										: []
							).map((op) => (
								<button
									type="button"
									key={op}
									className={
										op === "approve" || op === "reconcile"
											? "action-primary"
											: undefined
									}
									disabled={busy}
									onClick={() =>
										void act(async () => {
											const v = await client.POST(
												`${base}/runs/{id}/decision`,
												{
													params: { path: { ...path, id: currentRun.id } },
													headers,
													body: { operation: op, digest: currentRun.digest },
												},
											);
											check(v.response);
										})
									}
								>
									{op === "approve"
										? "Approve exact task"
										: op === "cancel"
											? "Cancel run"
											: "Recheck provider receipt"}
								</button>
							))}
						</article>
					)}
				</div>
			</section>
			<button
				type="button"
				aria-expanded={memoryQuery !== null}
				onClick={() => openMemory(memoryQuery === null ? "" : null)}
			>
				{memoryQuery === null ? "Open private memory" : "Close private memory"}
			</button>
			{memoryQuery !== null && (
				<AgentMemory
					key={workspace + memoryQuery}
					initial={memoryQuery}
					workspace={workspace}
					session={session}
					runs={view.runs}
				/>
			)}
		</section>
	);
}
