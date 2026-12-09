import { useEffect, useRef, useState } from "react";
import { client, type Session } from "./client";
import { DailyBriefings } from "./DailyBriefings";
import type { components } from "./generated/api";
import MorningReview from "./MorningReview";
import { ModelOptions, modelLabel } from "./ModelOptions";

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
	initialRoute,
	routes,
	targets,
	question,
	connect,
}: {
	workspace: string;
	session: Session;
	initialRoute: string;
	routes: string[];
	targets: Target[];
	question: string;
	connect: () => void;
}) {
	const [choice, setChoice] = useState(initialRoute);
	const route = routes.includes(choice) ? choice : "";
	const [picked, setPicked] = useState<string[]>([]);
	const [review, setReview] = useState<Schema["MorningReview"]>();
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [schedule, setSchedule] = useState(false);
	const [samples, setSamples] = useState(false);
	const [editing, setEditing] = useState(false);
	const pending = useRef<AbortController | null>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const previewResult = useRef<HTMLDivElement>(null);
	useEffect(() => () => pending.current?.abort(), []);
	useEffect(() => {
		if (schedule) return;
		if (review) {
			previewResult.current?.focus({ preventScroll: true });
			previewResult.current?.scrollIntoView({ block: "nearest" });
		}
	}, [review, schedule]);
	useEffect(() => heading.current?.focus(), []);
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
		if (pending.current || !feeds.length || !route) return;
		const ctl = new AbortController();
		pending.current = ctl;
		setBusy(true);
		setEditing(false);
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
	return (
		<>
			{schedule && review && (
				<DailyBriefings
					workspace={workspace}
					session={session}
					sources={feeds.map((t) => ({
						feed: t.id,
						read: { provider: t.provider, label: t.label, fixture: t.sample },
					}))}
					morning={{ route: review.route, repo }}
					back={() => setSchedule(false)}
				/>
			)}
			<div hidden={schedule}>
				<section className="source-briefing" aria-label="Morning agent">
					<header className="morning-heading">
						<h2 ref={heading} tabIndex={-1}>
							Morning agent
						</h2>
						<p>
							Find urgent requests and draft replies. You decide what to send.
						</p>
					</header>
					{review && (
						<div className="briefing-title">
							<small>
								{selected.length} source{selected.length === 1 ? "" : "s"} ·{" "}
								{modelLabel(review.route)}
							</small>
							<button
								type="button"
								aria-expanded={editing}
								onClick={() => setEditing(!editing)}
							>
								{editing ? "Hide settings" : "Edit sources or model"}
							</button>
						</div>
					)}
					{(!review || editing) && (
						<>
							<div className="briefing-title">
								<h3>Sources</h3>
								<small>
									{feeds.length} of 4 accounts{repo ? " · 1 repository" : ""}
								</small>
								<button type="button" onClick={connect}>
									Manage connections
								</button>
							</div>
							{missing.length > 0 && (
								<p role="status">
									Connect or sync {missing.join(", ")} to include them.
								</p>
							)}
							{!missing.length &&
								!targets.some(
									(t) =>
										t.ready &&
										t.provider !== "github" &&
										(samples || !t.sample),
								) && (
									<p role="status">
										Connect and sync Gmail, Slack or Calendar to start. You can
										include one GitHub repository.
									</p>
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
							<div className="review-model">
								<label>
									Review model
									<select
										disabled={busy}
										value={route}
										onChange={(e) => {
											setChoice(e.target.value);
											setReview(undefined);
											setError("");
										}}
									>
										<option value="">Choose a model</option>
										<ModelOptions routes={routes} />
									</select>
								</label>
								<p>
									The model receives up to three recent subjects, titles or
									message summaries per source.{" "}
									{route === "openrouter-free"
										? "OpenRouter can choose a different free provider each time."
										: ""}
								</p>
							</div>
							{repo && !feeds.length && (
								<p>Choose a synced account alongside GitHub.</p>
							)}
						</>
					)}
					{error && <p role="alert">{error}</p>}
					{review && (
						<div ref={previewResult} tabIndex={-1}>
							<MorningReview review={review} />
						</div>
					)}
					<div className="app-actions">
						<button
							type="button"
							className={review ? undefined : "action-primary"}
							disabled={busy || !feeds.length || !route}
							onClick={() => void preview()}
						>
							{busy
								? "Reviewing selected sources…"
								: review
									? "Refresh review"
									: "Preview morning agent"}
						</button>
						{review && route === review.route && (
							<button
								type="button"
								className="action-primary"
								onClick={() => setSchedule(true)}
							>
								Schedule morning agent
							</button>
						)}
					</div>
				</section>
			</div>
		</>
	);
}
