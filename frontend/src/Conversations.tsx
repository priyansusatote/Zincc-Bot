import {
	Dictation,
	ReadAloud,
	SelectionImport,
	notifyTurn,
} from "./DeviceClient";
import type { DashboardAttachment, DashboardPointer } from "./DashboardChat";

import { BriefingShortcut } from "./BriefingShortcut";
import { ModelOptions } from "./ModelOptions";
import { useDiscoveredApps } from "./DiscoveredApps";
import {
	lazy,
	type ComponentType,
	Suspense,
	useCallback,
	useLayoutEffect,
	useEffect,
	useRef,
	useState,
} from "react";
import { ThreadIndex } from "./ThreadIndex";
import { WorkspaceSearch } from "./WorkspaceSearch";
import { WorkspaceHome, type AgentDestination } from "./WorkspaceHome";
import { ToolBoundary } from "./ToolBoundary";
import { PageSections } from "./PageSections";
import type { InboxDrafts } from "./AgentInbox";
import {
	ArrowUp,
	ArrowDown,
	ArrowUpRight,
	Bot,
	BookOpen,
	ChevronDown,
	Compass,
	FileText,
	Layers,
	Menu,
	PanelLeft,
	MessageSquare,
	Monitor,
	Plus,
	Plug,
	Clock3,
	Workflow,
	X,
} from "lucide-react";
import { ApiError, client, type Session } from "./client";
const ChatApps = lazy(() =>
	import("./ChatApps").then((m) => ({ default: m.ChatApps })),
);
const AnswerText = lazy<
	ComponentType<{
		text: string;
		complete: boolean;
		streaming?: boolean;
		actions?: React.ReactNode;
		progress?: string;
	}>
>(() =>
	import("./AnswerText")
		.then((m) => ({ default: m.AnswerText }))
		.catch(() => ({
			default: ({ text }: { text: string }) => <p>{text}</p>,
		})),
);
const Research = lazy(() =>
	import("./Research").then((m) => ({ default: m.Research })),
);
const Knowledge = lazy(() =>
	import("./Knowledge").then((m) => ({ default: m.Knowledge })),
);
const CreativeStudio = lazy(() =>
	import("./CreativeStudio").then((m) => ({ default: m.CreativeStudio })),
);
const Integrations = lazy(() =>
	import("./Integrations").then((m) => ({ default: m.Integrations })),
);
const Workflows = lazy(() =>
	import("./Workflows").then((m) => ({ default: m.Workflows })),
);
const Runners = lazy(() =>
	import("./Runners").then((m) => ({ default: m.Runners })),
);
const Agents = lazy(() =>
	import("./Agents").then((m) => ({ default: m.Agents })),
);
const Sculpture = lazy(() =>
	import("./Sculpture").catch(() => ({ default: () => <></> })),
);
const AgentInbox = lazy(() => import("./AgentInbox"));
const DashboardChat = lazy(() =>
	import("./DashboardChat").then((m) => ({ default: m.DashboardChat })),
);
import {
	directory,
	replay,
	snapshot,
	submit,
	type Command,
	type Directory,
	type Snapshot,
} from "./conversation-client";

const interruption: Record<string, string> = {
	RATE_LIMITED:
		"Provider rate limit reached. Try another route or retry later.",
	OUTPUT_LIMIT: "The model reached its output limit before finishing.",
	TIMEOUT: "The model timed out. Retry or choose another route.",
	PROVIDER_ERROR: "The model provider could not complete this request.",
	INVALID_OUTPUT: "The model returned an incomplete or invalid response.",
};
type Props = {
	workspaceName: string;
	workspace: string;
	session: Session;
	refresh: () => void;
};
const destinations = [
	{ id: "chat", label: "Chat", title: "Conversations", icon: MessageSquare },
	{ id: "inbox", label: "Agent inbox", title: "Agent inbox", icon: Bot },
	{
		id: "agents",
		label: "Agents and runs",
		title: "Agent workspace",
		icon: Bot,
	},
	{
		id: "research",
		label: "Public web research",
		title: "Research",
		icon: Compass,
	},
	{
		id: "knowledge",
		label: "Documents & dashboards",
		title: "Document library",
		icon: BookOpen,
	},
	{
		id: "integrations",
		label: "Connections and routines",
		title: "Connections and routines",
		icon: Plug,
	},
	{ id: "runners", label: "My devices", title: "Devices", icon: Monitor },
	{
		id: "workflows",
		label: "Workflow packs",
		title: "Workflow packs",
		icon: Workflow,
	},
	{
		id: "studio",
		label: "Creative Studio",
		title: "Creative Studio",
		icon: Layers,
	},
] as const;
type Destination = (typeof destinations)[number]["id"];
const guidance: Record<Exclude<Destination, "chat" | "inbox">, string> = {
	agents: "Choose an agent, review a decision, or follow a run.",
	integrations:
		"Connect accounts, schedule routines, and inspect their results.",
	workflows: "Choose a workflow and prepare a case for review.",
	research: "Search public sources and inspect the evidence.",
	knowledge: "Open a document to explore its sources and dashboards.",
	studio: "Create, preview, and revise a design.",
	runners: "Pair a device and manage the work it can perform.",
};
export function Conversations({
	canPublishOffers,
	dashboardPointer,
	studioDirty,
	...props
}: Props & {
	canPublishOffers: boolean;
	studioDirty: React.RefObject<boolean>;
	dashboardPointer: React.RefObject<DashboardPointer | null>;
}) {
	const { workspace, refresh } = props;
	const [index, setIndex] = useState<Directory>();
	const [id, setId] = useState("");
	const [newChatRoute, setNewChatRoute] = useState("");
	const [active, setActive] = useState<Destination>("chat");
	const [attachment, setAttachment] = useState<DashboardAttachment>();
	useEffect(() => {
		const saved = dashboardPointer.current;
		if (
			!saved ||
			saved.workspace !== workspace ||
			saved.accountLabel !== props.session.accountLabel ||
			location.hash.startsWith("#selection=")
		)
			return;
		const ctl = new AbortController();
		void client
			.GET("/api/workspaces/{workspaceId}/knowledge/{doc}/dashboards", {
				params: { path: { workspaceId: workspace, doc: saved.document } },
				signal: ctl.signal,
			})
			.then(({ data, response }) => {
				if (ctl.signal.aborted || dashboardPointer.current !== saved) return;
				const board =
					response.ok &&
					data?.find(
						(b) => b.id === saved.dashboard && b.revision === saved.revision,
					);
				if (board)
					setAttachment({
						document: saved.document,
						dashboard: board.id,
						name: board.name,
						revision: board.revision,
					});
				else dashboardPointer.current = null;
			})
			.catch(() => {
				if (!ctl.signal.aborted && dashboardPointer.current === saved)
					dashboardPointer.current = null;
			});
		return () => ctl.abort();
	}, [workspace, props.session.accountLabel, dashboardPointer]);
	function detach() {
		dashboardPointer.current = null;
		setAttachment(undefined);
	}
	const [menu, setMenu] = useState(false);
	const [compact, setCompact] = useState(false);
	const [handoffGoal, setHandoffGoal] = useState("");
	const [inboxDrafts, setInboxDrafts] = useState<InboxDrafts>({});
	const [agentDestination, setAgentDestination] = useState<AgentDestination>();
	const [searchDraft, setSearchDraft] = useState("");
	const menuButton = useRef<HTMLButtonElement>(null);
	const stageHeading = useRef<HTMLElement>(null);
	function navigate(destination: Destination, threadId?: string) {
		if (
			active === "studio" &&
			destination !== "studio" &&
			studioDirty.current &&
			!window.confirm("Leave Creative Studio and discard unsaved edits?")
		)
			return;
		if (threadId || destination !== "chat") detach();
		if (threadId) setId(threadId);
		setHandoffGoal("");
		setAgentDestination(undefined);
		setSearchDraft("");
		setActive(destination);
		setMenu(false);
		requestAnimationFrame(() => stageHeading.current?.focus());
	}
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry loads the same directory.
	useEffect(() => {
		const controller = new AbortController();
		setFailed(false);
		directory(workspace, controller.signal)
			.then((d) => {
				if (controller.signal.aborted) return;
				setIndex(d);
				setId(crypto.randomUUID());
			})
			.catch((e) => {
				if (controller.signal.aborted) return;
				if (e instanceof ApiError && [401, 404].includes(e.status)) refresh();
				else setFailed(true);
			});
		return () => controller.abort();
	}, [workspace, refresh, attempt]);
	const saved = useCallback((key: string, title: string) => {
		setIndex((old) =>
			old && !old.threads.some((t) => t.id === key)
				? { ...old, threads: [{ id: key, title }, ...old.threads] }
				: old,
		);
	}, []);
	if (failed)
		return (
			<p role="alert">
				Couldn’t load conversations.{" "}
				<button type="button" onClick={() => setAttempt((n) => n + 1)}>
					Retry
				</button>
			</p>
		);
	if (!index || !id) return <p role="status">Loading conversations…</p>;
	const enabled = {
		chat: true,
		inbox: index.agentsEnabled,
		agents: index.agentsEnabled,
		runners: index.agentsEnabled,
		integrations: index.agentsEnabled,
		workflows: index.agentsEnabled,
		research: index.publicResearch,
		knowledge: index.knowledgeEnabled,
		studio: index.knowledgeEnabled,
	};
	const current = destinations.find((d) => d.id === active) ?? destinations[0];
	const thread = index.threads.find((item) => item.id === id);
	return (
		<div className="workstation" data-compact={compact}>
			<button
				className="mobile-menu"
				type="button"
				aria-expanded={menu}
				aria-controls="workspace-sidebar"
				ref={menuButton}
				onClick={() => setMenu(!menu)}
			>
				{menu ? <X /> : <Menu />}{" "}
				<span className="sr-only">Workspace menu</span>
			</button>
			{menu && (
				<button
					className="menu-backdrop"
					type="button"
					aria-label="Close workspace menu"
					onClick={() => {
						setMenu(false);
						menuButton.current?.focus();
					}}
				/>
			)}
			<aside
				id="workspace-sidebar"
				className={menu ? "rail expanded" : "rail"}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						setMenu(false);
						menuButton.current?.focus();
					}
				}}
			>
				<button
					className="new-chat"
					type="button"
					onClick={() => {
						navigate("chat", crypto.randomUUID());
					}}
				>
					<Plus size={17} /> New conversation
				</button>
				<nav aria-label="Workspace tools">
					{[
						{
							label: "Workspace",
							ids: ["chat", "inbox", "agents", "integrations", "workflows"],
						},
						{
							label: "Tools",
							ids: ["research", "knowledge", "studio", "runners"],
						},
					].map((group) => {
						const available = group.ids.flatMap((id) =>
							destinations.filter((d) => d.id === id && enabled[d.id]),
						);
						return (
							available.length > 0 && (
								<div className="nav-group" key={group.label}>
									<h2>{group.label}</h2>
									{available.map((d) => (
										<button
											type="button"
											key={d.id}
											data-destination={d.id}
											aria-current={active === d.id ? "page" : undefined}
											onClick={() => navigate(d.id)}
										>
											<d.icon size={17} />
											{d.label}
										</button>
									))}
								</div>
							)
						);
					})}
				</nav>
				<details className="history" open>
					<summary>
						<Clock3 size={13} /> Recent conversations{" "}
						<span>{index.threads.length}</span>
						<ChevronDown size={13} />
					</summary>
					{index.threads.length === 0 && (
						<small>Your conversations will appear here.</small>
					)}
					{index.threads.map((t) => (
						<button
							key={t.id}
							type="button"
							title={t.title}
							aria-current={
								id === t.id && active === "chat" ? "true" : undefined
							}
							onClick={() => {
								navigate("chat", t.id);
							}}
						>
							<MessageSquare size={14} />
							<span>{t.title}</span>
						</button>
					))}
				</details>
			</aside>
			<section
				className="stage"
				aria-label={current.title}
				tabIndex={-1}
				ref={stageHeading}
			>
				<header className="stage-bar">
					<button
						type="button"
						className="sidebar-size"
						aria-controls="workspace-sidebar"
						aria-expanded={!compact}
						aria-label={compact ? "Show sidebar" : "Hide sidebar"}
						title={compact ? "Show sidebar" : "Hide sidebar"}
						onClick={() => setCompact(!compact)}
					>
						<PanelLeft size={17} />
					</button>
					<current.icon size={16} />
					<span>{current.title}</span>
					{active === "chat" && (
						<>
							<span className="slash">/</span>
							<strong>
								{attachment?.name ?? thread?.title ?? "New thread"}
							</strong>
						</>
					)}
					<WorkspaceSearch
						items={[
							...destinations
								.filter((d) => enabled[d.id])
								.map((d) => ({
									id: d.id,
									label: d.label,
									group: "Workspace",
									open: () => navigate(d.id),
								})),
							...index.threads.map((t) => ({
								id: t.id,
								label: t.title,
								group: "Conversation",
								open: () => navigate("chat", t.id),
							})),
						]}
					/>
				</header>
				<div className="chat-page" hidden={active !== "chat" || !!attachment}>
					<Thread
						key={id}
						{...props}
						id={id}
						routes={index.routes}
						streamingRoutes={index.streamingRoutes}
						newChatRoute={newChatRoute}
						setNewChatRoute={setNewChatRoute}
						presets={index.presets ?? {}}
						saved={saved}
						existing={!!thread}
						appsEnabled={!!enabled.integrations}
						active={active === "chat" && !attachment}
						manageApps={() => navigate("integrations")}
						assignGoal={
							enabled.agents
								? (goal) => {
										navigate("agents");
										setHandoffGoal(goal);
									}
								: undefined
						}
						shortcuts={(openBriefing, draft) => (
							<nav className="shortcuts" aria-label="Start a task">
								{enabled.integrations && (
									<BriefingShortcut workspace={workspace} open={openBriefing} />
								)}
								{enabled.agents && (
									<button
										type="button"
										onClick={() => {
											navigate("agents");
											setHandoffGoal(draft);
										}}
									>
										<Bot />
										<span>
											<strong>Run an agent</strong>
											<small>Delegate a task</small>
										</span>
										<ArrowUpRight />
									</button>
								)}
								{enabled.research && (
									<button
										type="button"
										onClick={() => {
											navigate("research");
											setSearchDraft(draft);
										}}
									>
										<Compass />
										<span>
											<strong>Research a topic</strong>
											<small>Find public sources</small>
										</span>
										<ArrowUpRight />
									</button>
								)}
								{enabled.knowledge && (
									<button type="button" onClick={() => navigate("knowledge")}>
										<FileText />
										<span>
											<strong>Explore a PDF</strong>
											<small>Open your document library</small>
										</span>
										<ArrowUpRight />
									</button>
								)}
							</nav>
						)}
						activity={(draft) =>
							enabled.agents && (
								<WorkspaceHome
									workspace={workspace}
									all={() => navigate("agents")}
									open={(target) => {
										navigate("agents");
										setAgentDestination(target);
										if ("agent" in target) setHandoffGoal(draft);
									}}
								/>
							)
						}
					/>
				</div>
				{active === "chat" && attachment && (
					<ToolBoundary>
						<Suspense fallback={<p role="status">Opening dashboard…</p>}>
							<DashboardChat
								attachment={attachment}
								workspace={workspace}
								session={props.session}
								routes={index.routes}
								close={detach}
							/>
						</Suspense>
					</ToolBoundary>
				)}
				{active === "inbox" && (
					<ToolBoundary>
						<Suspense fallback={<p role="status">Opening agent inbox…</p>}>
							<AgentInbox
								autoRoute={!!props.session.actor}
								manageApps={
									enabled.integrations
										? () => navigate("integrations")
										: undefined
								}
								drafts={inboxDrafts}
								setDrafts={setInboxDrafts}
								workspace={workspace}
								session={props.session}
								open={(target) => {
									navigate("agents");
									setAgentDestination(target);
								}}
							/>
						</Suspense>
					</ToolBoundary>
				)}
				{active !== "chat" && active !== "inbox" && (
					<div className="tool-view" key={active}>
						<header className="tool-intro" data-destination={active}>
							<div className="tool-symbol">
								<current.icon size={23} />
							</div>
							<div>
								<h2>{current.title}</h2>
								<p>{guidance[active]}</p>
							</div>
							<PageSections />
						</header>
						<ToolBoundary>
							<Suspense
								fallback={<p role="status">Opening {current.title}…</p>}
							>
								{active === "agents" && (
									<Agents
										{...props}
										destination={agentDestination}
										initialGoal={handoffGoal}
									/>
								)}
								{active === "runners" && <Runners {...props} />}
								{active === "knowledge" && (
									<Knowledge
										{...props}
										onAsk={(target) => {
											dashboardPointer.current = {
												workspace,
												accountLabel: props.session.accountLabel,
												document: target.document,
												dashboard: target.dashboard,
												revision: target.revision,
											};
											setAttachment(target);
											navigate("chat");
										}}
									/>
								)}
								{active === "studio" && (
									<CreativeStudio
										{...props}
										routes={index.routes}
										dirtyRef={studioDirty}
									/>
								)}
								{active === "integrations" && <Integrations {...props} />}
								{active === "workflows" && (
									<Workflows
										{...props}
										canPublishOffers={canPublishOffers}
										routes={index.routes}
										researchSource={
											index.publicResearch
												? (index.researchSource ?? "English Wikipedia")
												: ""
										}
									/>
								)}
								{active === "research" && (
									<Research
										initialQuery={searchDraft}
										{...props}
										source={index.researchSource ?? "English Wikipedia"}
									/>
								)}
							</Suspense>
						</ToolBoundary>
					</div>
				)}
			</section>
		</div>
	);
}

const empty: Snapshot = { revision: 0, turns: [] };
function Thread({
	workspaceName,
	workspace,
	session,
	refresh,
	id,
	routes,
	streamingRoutes,
	newChatRoute,
	setNewChatRoute,
	presets,
	saved,
	existing,
	shortcuts,
	activity,
	assignGoal,
	appsEnabled,
	active,
	manageApps,
}: Props & {
	id: string;
	routes: string[];
	streamingRoutes?: string[];
	newChatRoute: string;
	setNewChatRoute: (route: string) => void;
	presets: Record<string, string>;
	saved: (id: string, title: string) => void;
	existing: boolean;
	shortcuts: (
		openBriefing: (scheduled?: boolean) => void,
		draft: string,
	) => React.ReactNode;
	activity: (draft: string) => React.ReactNode;
	assignGoal?: (goal: string) => void;
	appsEnabled: boolean;
	active: boolean;
	manageApps: () => void;
}) {
	const [usingApps, setUsingApps] = useState<
		false | "account" | "briefing" | "schedules"
	>(false);
	const [autoApps, setAutoApps] = useState(true);
	const discovery = useDiscoveredApps(
		workspace,
		session,
		active && !usingApps,
		manageApps,
		routes,
		assignGoal,
	);
	const [view, setView] = useState<Snapshot>(empty);
	const [ready, setReady] = useState(!existing);
	const [question, setQuestion] = useState("");
	const modelControl = useRef<HTMLSelectElement>(null);
	const [needsModel, setNeedsModel] = useState(false);
	const [pending, setPending] = useState<Command>();
	const sending = !!pending;
	const latest = view.turns.at(-1);
	const awaitingStart =
		pending &&
		latest?.id !== pending.turnId &&
		view.revision === pending.revision;
	const writing = latest?.state === "running";
	const drafting = writing || sending;
	const [retry, setRetry] = useState<Command>();
	const [choice, setChoice] = useState<string>();
	const [lastRoute, setLastRoute] = useState<string>();
	const selected =
		retry?.route ?? choice ?? (existing ? (lastRoute ?? "") : newChatRoute);
	const resolved = selected.startsWith("@")
		? presets[selected.slice(1)]
		: selected;
	const effectiveRoute = routes.includes(resolved) ? resolved : "";
	const route = effectiveRoute ? selected : "";
	const missingLastRoute =
		!!lastRoute && !routes.includes(lastRoute) && choice === undefined;
	const [error, setError] = useState("");
	const [link, setLink] = useState("");
	const [reload, setReload] = useState(0);
	const alive = useRef(false);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);
	const follow = existing || sending || !!retry;
	const awaitingWholeReply = !!(
		pending &&
		!pending.assistance &&
		streamingRoutes &&
		!streamingRoutes.includes(pending.route)
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: reload requests an authoritative snapshot after a command.
	useEffect(() => {
		if (!follow) return;
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout>;
		let state = empty;
		let needsSnapshot = existing;
		let quiet = 0;
		async function read() {
			try {
				const next = needsSnapshot
					? await snapshot(workspace, id, controller.signal)
					: await replay(workspace, id, state, controller.signal);
				if (controller.signal.aborted) return;
				if (
					state.turns.at(-1)?.state === "running" &&
					next.turns.at(-1)?.id === state.turns.at(-1)?.id &&
					next.turns.at(-1)?.state !== "running"
				)
					notifyTurn(session);
				quiet = state.revision === next.revision ? quiet + 1 : 0;
				state = next;
				if (existing && needsSnapshot)
					setLastRoute(
						(previous) => previous ?? next.turns.at(-1)?.route ?? "",
					);
				needsSnapshot = false;
				setView(next);
				if (!existing && next.turns[0])
					saved(id, next.turns[0].question.slice(0, 80));
				setReady(true);
				setLink("");
			} catch (e) {
				if (controller.signal.aborted) return;
				if (
					e instanceof ApiError &&
					(e.status === 401 ||
						e.status === 403 ||
						(e.status === 404 && (existing || state.revision > 0)))
				) {
					refresh();
					return;
				}
				if (!(e instanceof ApiError && e.status === 404))
					setLink("Reconnecting…");
			}
			timer = setTimeout(
				read,
				sending || state.turns.at(-1)?.state === "running" || !existing
					? awaitingWholeReply && state.turns.at(-1)?.state === "running"
						? 1200
						: quiet < 4
							? 220
							: 800
					: 2000,
			);
		}
		void read();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	}, [
		workspace,
		id,
		existing,
		follow,
		awaitingWholeReply,
		sending,
		reload,
		refresh,
		saved,
		session,
	]);
	async function send() {
		if (!ready || sending || discovery.busy || (writing && !retry)) return;
		if (!retry && !route) {
			setNeedsModel(true);
			modelControl.current?.focus();
			return;
		}
		const cmd: Command = retry ?? {
			turnId: crypto.randomUUID(),
			revision: view.revision,
			route: effectiveRoute,
			question,
		};
		setError("");
		if (!retry && appsEnabled && autoApps) {
			const prior = view.turns.at(-1);
			const decision = await discovery.discover(
				cmd.question,
				cmd.route,
				prior?.state === "completed" ? prior.assistance : undefined,
			);
			if (!alive.current) return;
			if (decision.delivered) setQuestion("");
			if (decision.handled) return;
			cmd.assistance = decision.assistance;
		}
		setPending(cmd);
		if (!retry) setQuestion("");
		try {
			await submit(workspace, id, cmd, session);
			saved(id, cmd.question.slice(0, 80));
			if (!alive.current) return;
			setRetry(undefined);
			setReady(false);
			setReload((n) => n + 1);
		} catch (e) {
			if (!alive.current) return;
			if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
				refresh();
				return;
			}
			if (e instanceof ApiError && [400, 409, 422].includes(e.status)) {
				setRetry(undefined);
				setQuestion((draft) => draft || cmd.question);
				setReload((n) => n + 1);
				setError(
					e.status === 409
						? "Conversation changed. Review it before sending again."
						: e.status === 422
							? "This conversation is full. Start a new one."
							: "Check your message and model route.",
				);
			} else {
				setRetry(cmd);
				setError("Delivery is uncertain. Retry the same message to check.");
			}
		} finally {
			if (alive.current) setPending(undefined);
		}
	}
	const fresh = !existing && !view.turns.length;
	const home = fresh && !usingApps && !discovery.visible && !sending;
	const transcript = useRef<HTMLDivElement>(null);
	const followEnd = useRef(true);
	const [awayFromLatest, setAwayFromLatest] = useState(false);
	// Follow content growth, including asynchronous Markdown and composer resizing.
	const lastId = latest?.id;
	const showTranscript = active && !usingApps && !discovery.morning && !home;
	useLayoutEffect(() => {
		const el = transcript.current;
		if (!el || !showTranscript) return;
		const pin = () => {
			if (followEnd.current) el.scrollTop = el.scrollHeight;
		};
		pin();
		const observer = new ResizeObserver(pin);
		observer.observe(el);
		const tail = el.lastElementChild;
		if (tail && (lastId || sending)) observer.observe(tail);
		return () => observer.disconnect();
	}, [showTranscript, lastId, sending]);
	useEffect(() => {
		if (discovery.visible && followEnd.current)
			transcript.current
				?.querySelector(".tool-exchange")
				?.scrollIntoView({ block: discovery.busy ? "nearest" : "start" });
	}, [discovery.visible, discovery.busy]);
	if (active && usingApps && appsEnabled)
		return (
			<div className="thread app-workspace">
				<Suspense fallback={<p role="status">Loading apps…</p>}>
					<ChatApps
						assignGoal={assignGoal}
						initialView={usingApps === "schedules" ? "briefing" : usingApps}
						initialSchedules={usingApps === "schedules"}
						workspace={workspace}
						session={session}
						initialRoute={effectiveRoute}
						question={question}
						setQuestion={setQuestion}
						close={() => setUsingApps(false)}
						connect={manageApps}
					/>
				</Suspense>
			</div>
		);
	if (discovery.morning)
		return (
			<div className="thread morning-thread">
				<div className="morning-workspace">
					<button
						type="button"
						className="return-chat"
						onClick={() => {
							discovery.reset();
							requestAnimationFrame(() =>
								document.getElementById("chat-message")?.focus(),
							);
						}}
					>
						<ChevronDown size={16} aria-hidden="true" /> Back to chat
					</button>
					{discovery.output}
				</div>
			</div>
		);
	return (
		<div className={home || (fresh && usingApps) ? "thread empty" : "thread"}>
			{fresh && usingApps ? null : home ? (
				<div className="welcome">
					<Suspense fallback={null}>{active && <Sculpture />}</Suspense>
					<time dateTime={new Date().toLocaleDateString("en-CA")}>
						<span aria-hidden="true" />
						{new Intl.DateTimeFormat(undefined, {
							weekday: "long",
							month: "long",
							day: "numeric",
						}).format(new Date())}
					</time>
					<h2>What needs doing?</h2>
					{active && appsEnabled && autoApps && routes.length > 0 && (
						<button
							className="morning-start"
							type="button"
							onClick={() =>
								void discovery.discover(
									"Set up a morning agent",
									effectiveRoute,
								)
							}
						>
							<Clock3 size={15} aria-hidden="true" /> Set up a morning agent{" "}
							<ArrowUpRight size={16} aria-hidden="true" />
						</button>
					)}
				</div>
			) : (
				<div
					className="transcript"
					ref={transcript}
					onScroll={(e) => {
						const el = e.currentTarget;
						followEnd.current =
							el.scrollHeight - el.scrollTop - el.clientHeight < 90;
						setAwayFromLatest(!followEnd.current);
					}}
				>
					{!ready && !view.turns.length && !pending && (
						<div role="status" className="reply-status">
							Opening conversation…
						</div>
					)}
					{view.turns.map((t) => (
						<article key={t.id} className="turn" tabIndex={-1}>
							<div className="user-message">
								<h3 className="sr-only">You</h3>
								<p>{t.question}</p>
							</div>
							<div className="reply-sheet" data-state={t.state}>
								<h3 className="speaker">
									<span className="mini-mark" aria-hidden="true">
										Z
									</span>{" "}
									Zincc{" "}
									<small>
										{t.assistance
											? (
													{
														weather: "Current weather",
														inventory: "Workspace access",
														analysis: "Planner + reviewer",
														research: "Public search + planner",
													} as Record<string, string>
												)[t.assistance]
											: t.route}
									</small>
									{t.state === "running" && (
										<span role="status" className="live-state">
											<i aria-hidden="true" />
											{link
												? "Reconnecting…"
												: t.answer
													? "Writing"
													: t.progress
														? "Working"
														: t.assistance === "weather"
															? "Checking conditions"
															: streamingRoutes &&
																	!streamingRoutes.includes(t.route)
																? "Waiting for full reply"
																: "Waiting for reply"}
										</span>
									)}
								</h3>
								{(t.answer || t.progress) && (
									<Suspense
										fallback={<small role="status">Formatting reply…</small>}
									>
										<AnswerText
											text={t.answer}
											streaming={active && t.state === "running"}
											actions={
												active && t === view.turns.at(-1) ? (
													<ReadAloud text={t.answer} />
												) : undefined
											}
											progress={t.progress}
											complete={t.state === "completed"}
										/>
									</Suspense>
								)}
								{t.state === "interrupted" && (
									<div className="interruption">
										<small className="reply-status" role="status">
											{interruption[t.failure ?? ""] ?? "Response interrupted"}
										</small>
										{!question && !drafting && !retry && !discovery.busy && (
											<button
												type="button"
												onClick={() => {
													setQuestion(t.question);
													document.getElementById("chat-message")?.focus();
												}}
											>
												Edit question
											</button>
										)}
									</div>
								)}
							</div>
						</article>
					))}
					{awaitingStart && (
						<div className="pending-question">
							<div className="user-message">{pending.question}</div>
							<span className="live-state" role="status">
								<i aria-hidden="true" />
								Sending request
							</span>
						</div>
					)}
					{!usingApps && appsEnabled && autoApps && discovery.output}
				</div>
			)}
			<div className={home ? "compose-area home-grid" : "compose-area"}>
				<div className="composer-column">
					{(view.turns.length > 1 ||
						awayFromLatest ||
						(writing && !!latest.answer)) && (
						<div className="thread-controls">
							{view.turns.length > 1 && (
								<ThreadIndex
									turns={view.turns}
									jump={(index) => {
										const el = transcript.current;
										const target =
											el?.querySelectorAll<HTMLElement>(":scope > .turn")[
												index
											];
										if (!el || !target) return;
										// Closing the modal restores focus to the composer. Let that finish
										// before moving focus and the scroll anchor into the transcript.
										followEnd.current = false;
										requestAnimationFrame(() => {
											if (el !== transcript.current || !target.isConnected)
												return;
											target.focus({ preventScroll: true });
											target.scrollIntoView({
												block: "start",
												behavior: "instant",
											});
											followEnd.current =
												el.scrollHeight - el.scrollTop - el.clientHeight < 90;
											setAwayFromLatest(!followEnd.current);
										});
									}}
								/>
							)}
							{writing && latest.answer && !awayFromLatest && (
								<button
									type="button"
									className="latest-reply"
									onClick={() => {
										followEnd.current = false;
										setAwayFromLatest(true);
									}}
								>
									Pause scrolling
								</button>
							)}
							{awayFromLatest && !fresh && (
								<button
									className="latest-reply"
									type="button"
									onClick={() => {
										const el = transcript.current;
										if (el) el.scrollTop = el.scrollHeight;
										followEnd.current = true;
										setAwayFromLatest(false);
									}}
								>
									<ArrowDown size={14} /> Latest reply
								</button>
							)}
						</div>
					)}
					{link && !writing && <p role="status">{link}</p>}
					{retry && (
						<details className="retry-preview">
							<summary>Check original message</summary>
							<p>{retry.question}</p>
						</details>
					)}
					{error && <p role="alert">{error}</p>}
					<form
						className="composer"
						onSubmit={(e) => {
							e.preventDefault();
							void send();
						}}
					>
						<label className="sr-only" htmlFor="chat-message">
							Message
						</label>
						<textarea
							id="chat-message"
							placeholder={
								drafting
									? "Draft your next message…"
									: home
										? "Ask a question or describe a task…"
										: "Ask a follow-up…"
							}
							value={question}
							maxLength={8000}
							rows={home ? 3 : 1}
							readOnly={discovery.busy || !!retry}
							onChange={(e) => setQuestion(e.target.value)}
							onKeyDown={(e) => {
								if (
									e.key === "Enter" &&
									!e.shiftKey &&
									!e.nativeEvent.isComposing
								) {
									e.preventDefault();
									e.currentTarget.form
										?.querySelector<HTMLButtonElement>(
											'button[type="submit"]:enabled',
										)
										?.click();
								}
							}}
						/>
						<SelectionImport
							account={session.accountLabel}
							workspace={workspaceName}
							onImport={(text) => {
								setAutoApps(false);
								setQuestion((old) =>
									(old ? old + "\n\n" + text : text).slice(0, 8000),
								);
							}}
						/>
						<div className="compose-tools">
							{question.length >= 7200 && (
								<small className="draft-limit">
									{8000 - question.length} characters left
								</small>
							)}
							{assignGoal && question.trim() && (
								<button
									className="apps-toggle"
									title="Delegate task"
									type="button"
									disabled={sending || discovery.busy || !!retry}
									onClick={() => assignGoal(question)}
								>
									<Bot size={16} /> <span>Delegate task</span>
								</button>
							)}
							{active && (
								<Dictation
									disabled={sending || discovery.busy || !!retry}
									append={(text) =>
										setQuestion((old) =>
											(old + " " + text).trim().slice(0, 8000),
										)
									}
								/>
							)}
							{appsEnabled && (
								<button
									type="button"
									className="apps-toggle"
									title="Connected apps"
									disabled={sending || discovery.busy || !!retry}
									onClick={() => setUsingApps("account")}
								>
									<Plug size={16} aria-hidden="true" />{" "}
									<span>Connected apps</span>
								</button>
							)}
							{appsEnabled && routes.length > 0 && (
								<label className="discovery-mode">
									<input
										type="checkbox"
										checked={autoApps}
										disabled={sending || discovery.busy || !!retry}
										onChange={(e) => {
											setAutoApps(e.target.checked);
											discovery.reset();
										}}
									/>
									<span>Find apps automatically</span>
									<b aria-hidden="true">Auto</b>
								</label>
							)}
							<div className="send-controls">
								{routes.length > 0 && (
									<label
										className="model-control"
										title={effectiveRoute || "Choose a model"}
									>
										<Layers size={15} />
										<span className="sr-only">Model route</span>
										<select
											ref={modelControl}
											aria-describedby={
												needsModel && !route
													? "model-help"
													: missingLastRoute && !route
														? "previous-model"
														: undefined
											}
											value={route}
											disabled={!ready || sending || discovery.busy || !!retry}
											onChange={(e) => {
												setChoice(e.target.value);
												if (!existing) setNewChatRoute(e.target.value);
												setNeedsModel(false);
											}}
										>
											<option value="">Choose a model</option>
											{Object.keys(presets).length > 0 && (
												<optgroup label="Routing presets">
													{Object.entries(presets)
														.filter(([, model]) => routes.includes(model))
														.map(([name, model]) => (
															<option key={name} value={`@${name}`}>
																{name} · {model}
															</option>
														))}
												</optgroup>
											)}
											{streamingRoutes?.length ? (
												<>
													<optgroup label="Streaming supported">
														<ModelOptions routes={streamingRoutes} />
													</optgroup>
													{routes.length > streamingRoutes.length && (
														<optgroup label="Whole replies">
															<ModelOptions
																routes={routes.filter(
																	(id) => !streamingRoutes.includes(id),
																)}
															/>
														</optgroup>
													)}
												</>
											) : (
												<optgroup
													label={
														streamingRoutes
															? "Whole replies"
															: "Configured routes"
													}
												>
													<ModelOptions routes={routes} />
												</optgroup>
											)}
										</select>
										<ChevronDown size={13} />
									</label>
								)}
								<button
									className="send"
									data-busy={!!(drafting || discovery.busy)}
									title="Send message (Enter). Shift + Enter adds a line."
									type="submit"
									aria-label={
										sending
											? "Sending…"
											: retry
												? "Retry message"
												: "Send message"
									}
									disabled={
										!routes.length ||
										!ready ||
										sending ||
										discovery.busy ||
										(!retry &&
											(view.turns.at(-1)?.state === "running" ||
												!question.trim()))
									}
								>
									{retry ? (
										"Retry"
									) : drafting || discovery.busy ? (
										<span className="send-busy" aria-hidden="true" />
									) : (
										<ArrowUp size={19} />
									)}
								</button>
							</div>
						</div>
						{missingLastRoute && !route && (
							<p
								role="status"
								id="previous-model"
								className="route-unavailable"
							>
								This chat last used <strong>{lastRoute}</strong>.{" "}
								{routes.length
									? "That route is unavailable. Choose another to continue."
									: "That route is unavailable."}
							</p>
						)}
						{needsModel && !route && (
							<p role="status" id="model-help">
								Choose which model may receive this conversation, then send your
								message.
							</p>
						)}
						{!routes.length && (
							<p className="no-route">
								Chat needs a configured model. You can still draft a task here.
							</p>
						)}
					</form>

					{!fresh && routes.length === 0 && appsEnabled && !usingApps && (
						<button type="button" onClick={() => setUsingApps("briefing")}>
							Open source briefing
						</button>
					)}
					{route && !usingApps && (
						<small className="route-note">
							{existing && !choice && lastRoute === effectiveRoute
								? "Continuing with "
								: "Next message to "}
							<strong>{effectiveRoute}</strong>
							{streamingRoutes &&
								(streamingRoutes.includes(effectiveRoute)
									? " · Streaming supported"
									: " · Whole reply")}{" "}
							· Recent turns included.{" "}
							{autoApps &&
								appsEnabled &&
								"Public lookups go online. Review app actions."}
						</small>
					)}
					{active &&
						home &&
						shortcuts(
							(scheduled) => setUsingApps(scheduled ? "schedules" : "briefing"),
							question,
						)}
				</div>
				{active && home && activity(question)}
			</div>
		</div>
	);
}
