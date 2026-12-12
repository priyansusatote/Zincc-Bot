import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, Bot, Inbox } from "lucide-react";
import { check, client } from "./client";
import type { components } from "./generated/api";

type Home = components["schemas"]["WorkspaceHome"];
export type AgentDestination =
	| { agent: Home["agents"][number] }
	| { memory: string }
	| { run: string };

export function WorkspaceHome({
	workspace,
	open,
	all,
}: {
	workspace: string;
	open: (target: AgentDestination) => void;
	all: () => void;
}) {
	const [value, setValue] = useState<Home>();
	const [error, setError] = useState(false);
	const [revision, retry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry starts a new authorized read.
	useEffect(() => {
		const ctl = new AbortController();
		let pending = false;
		async function read() {
			if (pending || document.hidden) return;
			pending = true;
			try {
				const res = await client.GET(
					"/api/workspaces/{workspaceId}/agents/home",
					{ params: { path: { workspaceId: workspace } }, signal: ctl.signal },
				);
				check(res.response);
				if (
					!res.data ||
					!Array.isArray(res.data.agents) ||
					!Array.isArray(res.data.reviews)
				)
					throw Error();
				if (!ctl.signal.aborted) {
					setValue(res.data);
					setError(false);
				}
			} catch {
				if (!ctl.signal.aborted) {
					setError(true);
					setValue(undefined);
				}
			} finally {
				pending = false;
			}
		}
		void read();
		const timer = setInterval(read, 30000);
		document.addEventListener("visibilitychange", read);
		return () => {
			ctl.abort();
			clearInterval(timer);
			document.removeEventListener("visibilitychange", read);
		};
	}, [workspace, revision]);
	if (error)
		return (
			<div className="desk-status" role="status">
				Workspace activity couldn’t load.{" "}
				<button type="button" onClick={() => retry((n) => n + 1)}>
					Retry activity
				</button>
			</div>
		);
	if (!value)
		return (
			<p className="desk-status" role="status">
				Loading workspace activity…
			</p>
		);
	return (
		<div className="work-desk">
			<div className="activity-column">
				<section aria-label="Needs your review">
					<header>
						<Inbox size={17} />
						<h3>Needs your review</h3>
					</header>
					{value.reviews.length ? (
						value.reviews.map((r) => (
							<button
								key={r.id}
								type="button"
								onClick={() => open({ run: r.id })}
							>
								<span>
									<strong>{r.label}</strong>
									<small>
										{r.state === "unknown"
											? "Check delivery"
											: "Review request"}
									</small>
								</span>
								<ArrowUpRight size={15} />
							</button>
						))
					) : (
						<p>No decisions waiting.</p>
					)}
				</section>
				{value.activeRuns && value.activeRuns.length > 0 && (
					<section aria-label="Active runs">
						<header>
							<Activity size={17} />
							<h3>Active runs</h3>
						</header>
						{value.activeRuns.map((run) => (
							<button
								type="button"
								key={run.id}
								onClick={() => open({ run: run.id })}
							>
								<span>
									<strong>{run.label}</strong>
									<small>
										{
											{
												queued: "Queued",
												running: "In progress",
												approved: "Approved",
											}[run.state]
										}
									</small>
								</span>
								<ArrowUpRight size={15} />
							</button>
						))}
					</section>
				)}
			</div>
			<section aria-label="Saved agents">
				<header>
					<Bot size={17} />
					<h3>Saved agents</h3>
					<button className="desk-all" type="button" onClick={all}>
						Manage
					</button>
				</header>
				{value.agents.length ? (
					value.agents.map((a) => (
						<button key={a.id} type="button" onClick={() => open({ agent: a })}>
							<span className="desk-monogram" aria-hidden="true">
								{Array.from(a.name.trim())[0]?.toUpperCase()}
							</span>
							<span>
								<strong>{a.name}</strong>
								<small>Version {a.version}</small>
							</span>
							<ArrowUpRight size={15} />
						</button>
					))
				) : (
					<button type="button" onClick={all}>
						Create your first agent <ArrowUpRight size={15} />
					</button>
				)}
			</section>
		</div>
	);
}
