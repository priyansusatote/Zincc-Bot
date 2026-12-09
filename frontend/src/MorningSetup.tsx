import { useEffect, useRef, useState } from "react";
import { client, type Session } from "./client";
import { DailyBriefings } from "./DailyBriefings";
import type { components } from "./generated/api";
import MorningReview from "./MorningReview";

type Schema = components["schemas"];
type Target = Schema["DiscoveryTarget"];
const names: Record<string, string> = {
	gmail: "Gmail",
	github: "GitHub",
	slack: "Slack",
	calendar: "Calendar",
};

export default function MorningSetup({
	workspace,
	session,
	route,
	targets,
	question,
	connect,
}: {
	workspace: string;
	session: Session;
	route: string;
	targets: Target[];
	question: string;
	connect: () => void;
}) {
	const [picked, setPicked] = useState<string[]>([]);
	const [review, setReview] = useState<Schema["MorningReview"]>();
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [schedule, setSchedule] = useState(false);
	const [samples, setSamples] = useState(false);
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	const selected = targets.filter((t) => picked.includes(t.id));
	const feeds = selected.filter((t) => t.provider !== "github");
	const repo = selected.find((t) => t.provider === "github");
	const missing = Object.entries(names)
		.filter(
			([provider, name]) =>
				question.toLowerCase().includes(name.toLowerCase()) &&
				!targets.some((t) => t.provider === provider && !t.sample && t.ready),
		)
		.map(([, name]) => name);
	async function preview() {
		if (pending.current || !feeds.length) return;
		const ctl = new AbortController();
		pending.current = ctl;
		setBusy(true);
		setReview(undefined);
		setError("");
		try {
			const r = await client.POST(
				"/api/workspaces/{workspaceId}/integrations/morning-review",
				{
					params: { path: { workspaceId: workspace } },
					headers: { [session.csrfHeader]: session.csrfToken },
					body: {
						route,
						githubTarget: repo?.id,
						feeds: feeds.map((t) => t.id),
					},
					signal: ctl.signal,
				},
			);
			if (ctl.signal.aborted) return;
			if (r.data) setReview(r.data);
			else
				setError(
					r.response.status === 409
						? "Refresh your connections and check the selected model before retrying."
						: "Couldn’t complete this review. Check your sources and try again.",
				);
		} catch {
			if (!ctl.signal.aborted) setError("Review interrupted. Try again.");
		} finally {
			pending.current = null;
			if (!ctl.signal.aborted) setBusy(false);
		}
	}
	if (schedule && review)
		return (
			<DailyBriefings
				workspace={workspace}
				session={session}
				sources={feeds.map((t) => ({
					feed: t.id,
					read: { provider: t.provider, label: t.label, fixture: t.sample },
				}))}
				morning={{ route, repo }}
				back={() => setSchedule(false)}
			/>
		);
	return (
		<section className="source-briefing" aria-label="Morning agent">
			<h3>Morning agent</h3>
			<p>
				Check up to four synced accounts and one GitHub repository. Flag
				time-sensitive requests and prepare replies for your review.
			</p>
			{missing.length > 0 && (
				<p role="status">
					Connect or sync {missing.join(", ")} to include them.
				</p>
			)}
			{(missing.length > 0 ||
				!targets.some(
					(t) => t.ready && !t.sample && t.provider !== "github",
				)) && (
				<button type="button" onClick={connect}>
					Manage connections
				</button>
			)}
			{targets.some((t) => t.sample) && (
				<label className="sample-toggle">
					<input
						type="checkbox"
						checked={samples}
						disabled={busy}
						onChange={(e) => {
							setSamples(e.target.checked);
							setReview(undefined);
							setPicked((ids) =>
								ids.filter((id) =>
									targets.some((t) => t.id === id && !t.sample),
								),
							);
						}}
					/>
					Show sample accounts
				</label>
			)}
			<div className="briefing-sources">
				{targets
					.filter((t) => samples || !t.sample)
					.map((t) => (
						<label key={t.id} className="briefing-source">
							<input
								type="checkbox"
								checked={picked.includes(t.id)}
								disabled={
									busy ||
									!t.ready ||
									(!picked.includes(t.id) &&
										feeds.length >= 4 &&
										t.provider !== "github")
								}
								onChange={(e) => {
									setPicked(
										e.target.checked
											? [...picked, t.id]
											: picked.filter((id) => id !== t.id),
									);
									setReview(undefined);
									setError("");
								}}
							/>
							<span>
								<strong>{t.label}</strong>
								<small>
									{names[t.provider]}
									{t.sample ? " · sample" : ""}
									{!t.ready ? " · needs sync" : ""}
								</small>
							</span>
						</label>
					))}
			</div>
			<p>
				Up to three recent subjects, titles or message summaries per selected
				source go to <strong>{route}</strong>.{" "}
				{route === "openrouter-free"
					? "OpenRouter chooses a compatible free provider on each request. "
					: ""}
				Delivery is manual.
			</p>
			{repo && !feeds.length && (
				<p>Choose a synced account alongside GitHub.</p>
			)}
			<div className="app-actions">
				<button
					type="button"
					className="action-primary"
					disabled={busy || !feeds.length}
					onClick={() => void preview()}
				>
					{busy
						? "Reviewing selected sources…"
						: review
							? "Refresh review"
							: "Preview morning agent"}
				</button>
				{review && (
					<button type="button" onClick={() => setSchedule(true)}>
						Schedule morning agent
					</button>
				)}
			</div>
			{error && <p role="alert">{error}</p>}
			{review && <MorningReview review={review} />}
		</section>
	);
}
