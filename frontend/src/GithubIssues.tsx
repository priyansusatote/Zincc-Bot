import { useCallback, useEffect, useRef, useState } from "react";
import { CircleDot, ArrowUpRight } from "lucide-react";
import { client, type Session } from "./client";
import { ToolActivity } from "./ToolActivity";
import type { components } from "./generated/api";
const root = "/api/workspaces/{workspaceId}/integrations/github";
type View = components["schemas"]["GithubView"];
type Issue = components["schemas"]["GithubIssue"];
type Props = {
	workspace: string;
	session: Session;
	draft?: string;
	manage?: boolean;
	routes?: string[];
	initialRoute?: string;
};
export function GithubIssues({
	workspace,
	session,
	draft = "",
	manage = false,
	routes = [],
	initialRoute = "",
}: Props) {
	const [view, setView] = useState<View>(),
		[text, setText] = useState(draft),
		[issues, setIssues] = useState<Issue[]>(),
		[link, setLink] = useState(""),
		[error, setError] = useState(""),
		[busy, setBusy] = useState(false);
	const [route, setRoute] = useState(initialRoute);
	const [message, setMessage] = useState("");
	const [operation, setOperation] = useState("");
	const [needsAssignee, setNeedsAssignee] = useState(false);
	const [kind, setKind] = useState("issues");
	const [assignee, setAssignee] = useState("");
	const attempt = useRef(crypto.randomUUID()),
		lock = useRef(false);
	const params = { path: { workspaceId: workspace } },
		headers = { [session.csrfHeader]: session.csrfToken };
	const load = useCallback(
		async (signal?: AbortSignal) => {
			const r = await client.GET(root, {
				params: { path: { workspaceId: workspace } },
				signal,
			});
			if (!r.data) throw Error("GitHub status unavailable.");
			if (!signal?.aborted) setView(r.data);
		},
		[workspace],
	);
	useEffect(() => {
		const ctl = new AbortController();
		load(ctl.signal).catch(() => {
			if (!ctl.signal.aborted) setError("GitHub status unavailable.");
		});
		return () => ctl.abort();
	}, [load]);
	async function run(label: string, fn: () => Promise<void>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(true);
		setOperation(label);
		setMessage("");
		setError("");
		setIssues(undefined);
		try {
			await fn();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Request interrupted.");
		} finally {
			try {
				await load();
			} catch {
				setError("Could not refresh GitHub status.");
			}
			lock.current = false;
			setBusy(false);
		}
	}
	function checked(response: Response) {
		if (!response.ok)
			throw Error(
				response.status === 409
					? "Complete GitHub consent or reconnect the account."
					: response.status === 400
						? "Check the selected model and request length."
						: response.status === 429 || response.status === 504
							? "The planner is busy or timed out. Retry or choose another model."
							: "Could not confirm the result. Review the issue activity before retrying.",
			);
	}
	function ask(request: string, id: string) {
		return run("GitHub request", async () => {
			const r = await client.POST(`${root}/ask`, {
				params,
				headers,
				body: { attempt: id, request, route },
			});
			checked(r.response);
			if (!r.data) throw Error("GitHub returned no result.");
			setNeedsAssignee(!!r.data.needsAssignee);
			setKind(r.data.kind ?? "issues");
			setAssignee(r.data.assignee ?? "");
			if (r.data.message) setMessage(r.data.message);
			else if (!r.data.proposal) setIssues(r.data.issues);
		});
	}
	return (
		<section aria-label="GitHub activity">
			<h3>GitHub activity</h3>
			{operation && (
				<ToolActivity
					calls={[operation]}
					progress={busy ? "Waiting for GitHub…" : undefined}
					uncertain={!!error}
				/>
			)}
			{error && <p role="alert">{error}</p>}
			{view && (
				<>
					<p>
						{view.repository || "Repository unconfigured"} ·{" "}
						{view.linked ? "Account link saved" : "Disconnected"}
					</p>
					{manage &&
						(!view.linked ? (
							<button
								type="button"
								disabled={busy || !view.enabled}
								onClick={() =>
									void run("Start GitHub connection", async () => {
										const r = await client.POST(`${root}/connect`, {
											params,
											headers,
										});
										checked(r.response);
										if (r.data) setLink(r.data.url);
									})
								}
							>
								Connect GitHub
							</button>
						) : (
							<button
								type="button"
								disabled={busy}
								onClick={() =>
									void run("Disconnect GitHub", async () => {
										const r = await client.POST(`${root}/disconnect`, {
											params,
											headers,
										});
										checked(r.response);
										setLink("");
									})
								}
							>
								Disconnect GitHub
							</button>
						))}
					{link && (
						<p>
							<a href={link} target="_blank" rel="noreferrer">
								Authorize your GitHub account
							</a>
						</p>
					)}
					{!manage &&
						(!view.linked ? (
							<p>Open Connections and routines to connect GitHub.</p>
						) : (
							<form
								onSubmit={(e) => {
									e.preventDefault();
									void ask(text, attempt.current);
								}}
							>
								<label>
									GitHub request
									<textarea
										maxLength={2200}
										disabled={busy}
										value={text}
										onChange={(e) => {
											setText(e.target.value);
											setNeedsAssignee(false);
											setMessage("");
											attempt.current = crypto.randomUUID();
											setIssues(undefined);
										}}
										placeholder="Ask about pull requests, commits or issues…"
									/>
								</label>
								<small>
									The selected model interprets free-form requests. Creating an
									issue requires your approval.
								</small>
								<label>
									Planner model
									<select
										value={route}
										disabled={busy}
										onChange={(e) => setRoute(e.target.value)}
									>
										<option value="">Choose a model</option>
										{routes.map((r) => (
											<option key={r}>{r}</option>
										))}
									</select>
								</label>
								<button
									disabled={busy || !text.trim() || !routes.includes(route)}
									type="submit"
								>
									Run request
								</button>
							</form>
						))}
					{needsAssignee ? (
						<AssigneePrompt
							busy={busy}
							submit={(q) => void ask(q, crypto.randomUUID())}
						/>
					) : (
						message && <p role="status">{message}</p>
					)}
					{issues && (
						<IssueList
							repository={view.repository}
							issues={issues}
							kind={kind}
							assignee={assignee}
						/>
					)}
					{!manage &&
						view.proposals.map((p) => (
							<IssuePreview
								key={p.id}
								proposal={p}
								busy={busy}
								approve={() =>
									void run("Create approved GitHub issue", async () => {
										const r = await client.POST(`${root}/approve/{id}`, {
											params: { path: { ...params.path, id: p.id } },
											headers,
										});
										checked(r.response);
									})
								}
							/>
						))}
				</>
			)}
		</section>
	);
}

export function IssueList({
	repository,
	issues,
	kind = "issues",
	assignee,
}: {
	repository: string;
	issues: Issue[];
	kind?: string;
	assignee?: string;
}) {
	return (
		<section
			className="issue-results"
			aria-label={
				kind === "issues" ? "GitHub issue results" : "GitHub activity results"
			}
		>
			<header>
				<CircleDot size={18} aria-hidden="true" />
				<div>
					<small>GitHub · {repository}</small>
					<h4>
						{kind === "pulls"
							? "Open pull requests"
							: kind === "commits"
								? "Recent commits"
								: assignee
									? `Open issues assigned to @${assignee}`
									: "Open issues"}
					</h4>
				</div>
			</header>
			{issues.length ? (
				<ul>
					{issues.map((i) => (
						<li key={i.url}>
							<a href={i.url} target="_blank" rel="noreferrer">
								<small aria-hidden="true">
									{kind === "commits"
										? i.url.split("/").at(-1)?.slice(0, 7)
										: "#" + i.url.split("/").at(-1)}
								</small>
								<span>{i.title}</span>
								<ArrowUpRight size={15} aria-hidden="true" />
							</a>
						</li>
					))}
				</ul>
			) : (
				<p>
					{kind === "pulls"
						? "No open pull requests."
						: kind === "commits"
							? "No recent commits."
							: assignee
								? `No open issues for @${assignee} on this page.`
								: "No open issues on the retrieved page."}
				</p>
			)}
		</section>
	);
}

export function AssigneePrompt({
	busy,
	submit,
}: {
	busy: boolean;
	submit: (request: string) => void;
}) {
	const [login, setLogin] = useState("");
	const handle = login.trim().replace(/^@/, "");
	const valid =
		/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(handle) &&
		handle.toLowerCase() !== "none";
	return (
		<form
			className="assignee-form"
			onSubmit={(e) => {
				e.preventDefault();
				if (valid && !busy) submit("open issues assigned to @" + handle);
			}}
		>
			<label>
				Which GitHub username should I look up?
				<input
					autoComplete="off"
					value={login}
					placeholder="@username"
					maxLength={40}
					onChange={(e) => setLogin(e.target.value)}
				/>
			</label>
			<button type="submit" disabled={!valid || busy}>
				Find assigned issues
			</button>
		</form>
	);
}

export function IssuePreview({
	proposal: p,
	busy,
	approve,
}: {
	proposal: components["schemas"]["GithubProposal"];
	busy: boolean;
	approve: () => void;
}) {
	return (
		<article className="issue-preview" aria-label={`GitHub issue · ${p.title}`}>
			<div className="run-heading">
				<span className="run-state" data-state={p.state}>
					{p.state === "preview"
						? "Awaiting approval"
						: p.state === "complete"
							? "Created"
							: "Delivery unconfirmed"}
				</span>
				<small>GitHub · {p.repository}</small>
			</div>
			<strong>{p.title}</strong>
			<p style={{ whiteSpace: "pre-wrap" }}>{p.body}</p>
			{p.state === "preview" ? (
				<button
					type="button"
					className="action-primary"
					disabled={busy}
					onClick={approve}
				>
					Approve issue creation
				</button>
			) : p.state === "complete" ? (
				<a href={p.url} target="_blank" rel="noreferrer">
					Open created issue
				</a>
			) : (
				<p>
					Submitted. Check the repository for delivery before creating another
					draft.
				</p>
			)}
		</article>
	);
}
