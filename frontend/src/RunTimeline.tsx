import { useEffect, useState } from "react";
import type { components } from "./generated/api";
import { stateLabels } from "./RunAnswer";

type Event = components["schemas"]["RunTraceEvent"];
const labels: Record<string, string> = {
	...stateLabels,
	history: "Loaded prior conversation",
	model: "Asked the model",
	memory: "Checked private memory",
	delegated: "Assigned independent reviews",
	review: "Reviewing the goal",
	synthesis: "Combining reviews",
	"tasks.read": "Reading tasks",
	"tasks.result": "Received tasks",
	dispatching: "Sending approved task",
};
// Evaluate observable workflow invariants separately from answer quality.
function ExecutionChecks({ events }: { events: Event[] }) {
	const lead = events.filter((e) => e.slot === 0);
	if (lead.at(-1)?.event !== "completed") return null;
	const join = lead.find((e) => e.event === "synthesis");
	const reviewers = events.filter((e) => e.slot > 0 && e.event === "queued");
	const reads = lead.filter((e) => e.event === "tasks.read");
	const writes = lead.filter((e) => e.event === "dispatching");
	const checks: string[] = [];
	if (join) {
		const finished = reviewers.filter((r) =>
			events.some(
				(e) => e.slot === r.slot && e.event === "completed" && e.seq < join.seq,
			),
		);
		checks.push(
			finished.length +
				" / " +
				reviewers.length +
				" reviews completed before synthesis",
		);
	}
	if (reads.length) {
		const verified = reads.filter((r) =>
			lead.some(
				(e) => e.step === r.step && e.seq > r.seq && e.event === "tasks.result",
			),
		);
		checks.push(
			verified.length + " / " + reads.length + " reads returned data",
		);
	}
	if (writes.length) {
		checks.push(
			writes.every((w) =>
				lead.some((e) => e.event === "approved" && e.seq < w.seq),
			)
				? "Approval recorded before dispatch"
				: "Check approval history",
		);
	}
	if (!checks.length) return null;
	return (
		<div className="execution-checks">
			<strong>Execution checks</strong>
			{checks.map((c) => (
				<span key={c}>{c}</span>
			))}
		</div>
	);
}
export function RunTimeline({
	workspace,
	run,
	live,
}: {
	workspace: string;
	run: string;
	live: boolean;
}) {
	const [expanded, expand] = useState(live);
	const [events, setEvents] = useState<Event[]>([]);
	const [error, setError] = useState(false);
	const [retry, refresh] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: user can reopen a disconnected stream.
	useEffect(() => {
		if (!expanded && !live) return;
		let stream: EventSource | undefined;
		let timeout: ReturnType<typeof setTimeout>;
		function stop() {
			stream?.close();
			clearTimeout(timeout);
		}
		function start() {
			stop();
			if (document.hidden) return;
			const source = new EventSource(
				"/api/workspaces/" +
					encodeURIComponent(workspace) +
					"/agents/runs/" +
					encodeURIComponent(run) +
					"/trace",
			);
			stream = source;
			function fail() {
				stop();
				setError(true);
			}
			source.onmessage = (message) => {
				try {
					const batch: Event[] = JSON.parse(message.data);
					if (
						!Array.isArray(batch) ||
						!batch.every(
							(e) =>
								Number.isSafeInteger(e.seq) &&
								typeof e.agent === "string" &&
								typeof e.event === "string" &&
								Number.isFinite(Date.parse(e.at)),
						)
					)
						throw Error();
					setEvents(batch);
					setError(false);
					if (!live) stop();
				} catch {
					fail();
				}
			};
			source.addEventListener("end", stop);
			source.onerror = fail;
			if (live) timeout = setTimeout(start, 14500);
		}
		start();
		document.addEventListener("visibilitychange", start);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", start);
		};
	}, [workspace, run, expanded, live, retry]);
	const last = events.at(-1);
	return (
		<details
			className="run-trace"
			data-live={live && !error}
			open={expanded}
			onToggle={(e) => expand(e.currentTarget.open)}
		>
			<summary>
				{live ? "Live activity" : "Activity"}
				{last ? " · " + (labels[last.event] ?? last.event) : ""}
			</summary>
			{error ? (
				<button
					type="button"
					onClick={() => {
						setError(false);
						refresh((n) => n + 1);
					}}
				>
					Trace unavailable · Retry
				</button>
			) : !last ? (
				<small>Connecting…</small>
			) : null}
			{!!events.length && (
				<ol>
					{events.map((e) => (
						<li key={e.seq}>
							<time dateTime={e.at}>
								{((Date.parse(e.at) - Date.parse(events[0].at)) / 1000).toFixed(
									1,
								)}
								s
							</time>
							<span>
								{e.slot > 0 && <strong>{e.agent} · </strong>}
								{labels[e.event] ?? e.event}
							</span>
						</li>
					))}
				</ol>
			)}
			<ExecutionChecks events={events} />
		</details>
	);
}
