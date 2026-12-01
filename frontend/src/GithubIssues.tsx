import { useCallback, useEffect, useRef, useState } from "react";
import { client, type Session } from "./client";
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
	async function run(fn: () => Promise<void>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(true);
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
	return (
		<section aria-label="GitHub issues">
			<h3>GitHub issues</h3>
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
									void run(async () => {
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
									void run(async () => {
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
									void run(async () => {
										const r = await client.POST(`${root}/ask`, {
											params,
											headers,
											body: { attempt: attempt.current, request: text, route },
										});
										checked(r.response);
										if (r.data?.message) setMessage(r.data.message);
										else if (r.data && !r.data.proposal)
											setIssues(r.data.issues);
									});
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
											setMessage("");
											attempt.current = crypto.randomUUID();
											setIssues(undefined);
										}}
										placeholder="Ask about open issues or describe a problem to file…"
									/>
								</label>
								<small>
									The planner receives your request. Issue creation requires
									your approval.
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
					{message && <p role="status">{message}</p>}
					{issues && <IssueList repository={view.repository} issues={issues} />}
					{!manage &&
						view.proposals.map((p) => (
							<IssuePreview
								key={p.id}
								proposal={p}
								busy={busy}
								approve={() =>
									void run(async () => {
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
}: {
	repository: string;
	issues: Issue[];
}) {
	return (
		<>
			<h4>Open issues in {repository}</h4>
			{issues.length ? (
				<ul>
					{issues.map((i) => (
						<li key={i.url}>
							<a href={i.url} target="_blank" rel="noreferrer">
								{i.title}
							</a>
						</li>
					))}
				</ul>
			) : (
				<p>No open issues on the retrieved page.</p>
			)}
		</>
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
