import {
	lazy,
	Suspense,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { CalendarClock, Clock3 } from "lucide-react";
import { client, check, type Session } from "./client";
import type { components } from "./generated/api";
import { briefingTime } from "./briefing-time";
import { modelLabel } from "./ModelOptions";

type Schema = components["schemas"];
const MorningReview = lazy(() => import("./MorningReview"));
type Props = {
	workspace: string;
	session: Session;
	sources?: {
		feed: string;
		read: Pick<Schema["ChatRead"], "label" | "provider" | "fixture">;
	}[];
	morning?: { route: string; repo?: Schema["DiscoveryTarget"] };
	back: () => void;
};
const base = "/api/workspaces/{workspaceId}/integrations";
const providerNames: Record<string, string> = {
	gmail: "Gmail",
	slack: "Slack",
	calendar: "Google Calendar",
};

export function DailyBriefings({
	workspace,
	session,
	sources,
	back,
	morning,
}: Props) {
	const [directory, setDirectory] =
		useState<Schema["BriefingScheduleDirectory"]>();
	const [editing, setEditing] = useState(!!sources);
	const [name, setName] = useState(
		morning ? "Morning agent" : "Morning briefing",
	);
	const [time, setTime] = useState("08:00");
	const [zone, setZone] = useState(
		() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
	);
	const [error, setError] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [busy, setBusy] = useState(false);
	const [uncertain, setUncertain] = useState(false);
	const [upgradeApproved, setUpgradeApproved] = useState(false);
	const [samples, setSamples] = useState(false);
	const [opened, setOpened] = useState("");
	const [receipt, setReceipt] = useState<{
		state: string;
		receipt: string;
		created_at: string;
		review?: Schema["MorningReview"];
	} | null>();
	const lifetime = useRef<AbortController | null>(null);
	const working = useRef(false);
	const id = useRef("");
	const attempts = useRef(new Map<string, string>());
	const params = { path: { workspaceId: workspace } };
	const headers = { [session.csrfHeader]: session.csrfToken };
	const load = useCallback(
		async (signal: AbortSignal) => {
			const r = await client.GET(`${base}/briefing-schedules`, {
				params: { path: { workspaceId: workspace } },
				signal,
			});
			check(r.response);
			if (!r.data) throw Error();
			if (!signal.aborted) setDirectory(r.data);
		},
		[workspace],
	);
	useEffect(() => {
		const ctl = new AbortController();
		lifetime.current = ctl;
		void load(ctl.signal).catch(() => {
			if (!ctl.signal.aborted) setError("Couldn’t load your daily briefings.");
		});
		return () => ctl.abort();
	}, [load]);
	async function work(fn: (signal: AbortSignal) => Promise<unknown>) {
		const ctl = lifetime.current;
		if (!ctl || ctl.signal.aborted || working.current) return;
		working.current = true;
		setBusy(true);
		setError("");
		try {
			await fn(ctl.signal);
		} catch {
			if (!ctl.signal.aborted)
				setError("Couldn’t confirm the response. Try again.");
		} finally {
			working.current = false;
			if (!ctl.signal.aborted) setBusy(false);
		}
	}
	async function save(signal: AbortSignal) {
		if (!directory || !sources || !reader || !compatible) return;
		id.current ||= crypto.randomUUID();
		setUncertain(true);
		const r = await client.POST(`${base}/briefing-schedules`, {
			params,
			headers,
			signal,
			body: {
				id: id.current,
				name,
				time,
				zone,
				feeds: sources.map((s) => s.feed),
				version: reader.version,
				digest: reader.digest,
				replaceDigest: upgradeApproved ? directory.skill.digest : undefined,
				reviewRoute: morning?.route,
				githubTarget: morning?.repo?.id,
			},
		});
		if (signal.aborted) return;
		if (!r.response.ok) {
			if (r.response.status < 500) setUncertain(false);
			setError(
				r.response.status === 409
					? "The sources or permissions changed. Return to the briefing, refresh it and review the schedule again."
					: r.response.status === 400
						? "Check the schedule name, time and time zone."
						: "Couldn’t confirm the schedule. Retry or check your daily briefings.",
			);
			return;
		}
		if (r.data?.id !== id.current) throw Error();
		setEditing(false);
		setSamples(sources.some((s) => s.read.fixture));
		setConfirmation(
			morning ? "Morning agent scheduled." : "Daily briefing scheduled.",
		);
		setUncertain(false);
		await load(signal);
	}
	async function latest(schedule: string, signal: AbortSignal, cause?: string) {
		setOpened(schedule);
		if (!cause) setReceipt(undefined);
		const r = await client.GET(`${base}/briefing-schedules/{id}/latest`, {
			params: { path: { ...params.path, id: schedule } },
			signal,
		});
		check(r.response);
		if (!r.data) throw Error();
		const row = r.data[0];
		if (signal.aborted || (cause && row?.cause !== cause)) return false;
		setReceipt(row ?? null);
		return row && row.state !== "queued";
	}
	async function runNow(schedule: string, signal: AbortSignal) {
		const attempt = attempts.current.get(schedule) ?? crypto.randomUUID();
		attempts.current.set(schedule, attempt);
		setOpened(schedule);
		setReceipt(undefined);
		setConfirmation("Requesting a new review…");
		try {
			const r = await client.POST(`${base}/routines/{id}`, {
				params: { path: { ...params.path, id: schedule } },
				headers,
				signal,
				body: { action: "run", attempt },
			});
			check(r.response);
			if (signal.aborted) return;
			setConfirmation("Review queued. Waiting for the result…");
			for (let i = 0; i < 50 && !signal.aborted; i++) {
				if (await latest(schedule, signal, "manual/" + attempt)) {
					attempts.current.delete(schedule);
					setConfirmation("");
					return;
				}
				await new Promise((resolve) => setTimeout(resolve, 2000));
			}
			if (!signal.aborted) {
				attempts.current.delete(schedule);
				setConfirmation(
					"Run requested. Check the latest result again shortly.",
				);
			}
		} catch {
			if (!signal.aborted) {
				setConfirmation("");
				setError(
					"Couldn’t confirm this run. Retry Run now to check the same request.",
				);
			}
		}
	}
	const upgrade =
		morning &&
		sources?.some(
			(s) => !directory?.skill.permissions.includes(s.read.provider),
		)
			? directory?.upgrade
			: undefined;
	const reader = upgradeApproved ? upgrade : directory?.skill;
	const compatible = sources?.every((s) =>
		reader?.permissions.includes(s.read.provider),
	);
	const visible =
		directory?.schedules.filter((s) => samples || !s.sample) ?? [];
	return (
		<section className="daily-brief" aria-label="Daily briefings">
			<header>
				<CalendarClock aria-hidden="true" size={22} />
				<h3>
					{editing
						? morning
							? "Schedule your morning agent"
							: "Schedule this briefing"
						: "My daily briefings"}
				</h3>
			</header>
			{error && <p role="alert">{error}</p>}
			{confirmation && <p role="status">{confirmation}</p>}
			{!directory ? (
				error ? (
					<button type="button" onClick={() => void work(load)}>
						Retry
					</button>
				) : (
					<p role="status">Loading schedules…</p>
				)
			) : editing && sources ? (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void work(save);
					}}
				>
					<p>
						Read{" "}
						{sources
							.map((s) => s.read.label + (s.read.fixture ? " (sample)" : ""))
							.join(", ")}
						{morning?.repo ? " and GitHub · " + morning.repo.label : ""} each
						day. Results appear here while your Zincc server is running.
					</p>
					{morning && (
						<p>
							Each day, send up to three recent subjects, titles or summaries
							per selected source to{" "}
							<strong>{modelLabel(morning.route)}</strong> for prioritization
							and draft replies.{" "}
							{morning.route === "openrouter-free"
								? "The free provider can change on each run. "
								: ""}
							You control delivery in the source app.
						</p>
					)}
					<fieldset disabled={busy || uncertain}>
						<label>
							Briefing name
							<input
								required
								maxLength={80}
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
						</label>
						<div className="daily-fields">
							<label>
								Daily at
								<input
									type="time"
									required
									value={time}
									onChange={(e) => setTime(e.target.value)}
								/>
							</label>
							<label>
								Time zone
								<input
									required
									maxLength={80}
									value={zone}
									onChange={(e) => setZone(e.target.value)}
								/>
							</label>
						</div>
					</fieldset>
					<p className="daily-permissions">
						{directory.installed
							? "Approved reader"
							: "Scheduling enables a read-only briefing skill"}{" "}
						·{" "}
						{directory.skill.permissions
							.map((p) => providerNames[p] ?? p)
							.join(", ")}
						. This schedule reads only the accounts above.
					</p>
					{upgrade ? (
						<label className="sample-toggle">
							<input
								type="checkbox"
								disabled={busy || uncertain}
								checked={upgradeApproved}
								onChange={(e) => setUpgradeApproved(e.target.checked)}
							/>
							Enable the Gmail, Slack and Calendar reader for this workspace
							account when I confirm. This pauses my older briefing routines,
							including event triggers. Recreate them with the new reader to
							continue.
						</label>
					) : (
						!compatible && (
							<p role="status">
								The installed reader doesn’t cover all these apps. Review the
								briefing version in Connections and routines.
							</p>
						)
					)}
					<button
						className="action-primary"
						type="submit"
						disabled={busy || !compatible || !name.trim()}
					>
						{busy
							? "Saving…"
							: uncertain
								? "Retry same schedule"
								: "Confirm daily schedule"}
					</button>
				</form>
			) : (
				<>
					{directory.schedules.some((s) => s.sample) && (
						<label className="sample-toggle">
							<input
								type="checkbox"
								checked={samples}
								onChange={(e) => {
									setSamples(e.target.checked);
									setOpened("");
									setReceipt(undefined);
								}}
							/>
							Show sample schedules
						</label>
					)}
					{visible.length === 0 && (
						<p>
							No daily briefings to show. Build a briefing from your accounts,
							then choose <strong>Make this daily</strong>.
						</p>
					)}
					{visible.map((s) => (
						<article className="daily-schedule" key={s.id}>
							<header>
								<span className="daily-clock">
									<Clock3 size={18} />
								</span>
								<h4>{s.name}</h4>
								{s.reviewRoute && (
									<small>{modelLabel(s.reviewRoute)} · Drafts for review</small>
								)}
								<small className="schedule-status" data-active={!s.paused}>
									{s.paused ? "Paused" : "Active"}
									{s.sample ? " · sample" : ""}
								</small>
							</header>
							<dl className="schedule-facts">
								<div>
									<dt>Every day</dt>
									<dd>
										{s.time} <small>{s.zone}</small>
									</dd>
								</div>
								{!s.paused && s.nextTime && (
									<div>
										<dt>Next run</dt>
										<dd>{briefingTime(s.nextTime, s.zone)}</dd>
									</div>
								)}
							</dl>
							<div className="app-actions">
								{s.reviewRoute && !s.paused && (
									<button
										type="button"
										disabled={busy}
										onClick={() => void work((signal) => runNow(s.id, signal))}
									>
										Run now
									</button>
								)}
								<button
									type="button"
									disabled={busy}
									onClick={() => void work((signal) => latest(s.id, signal))}
								>
									{opened === s.id
										? "Refresh latest result"
										: "Open latest result"}
								</button>
								<button
									type="button"
									disabled={busy}
									onClick={() =>
										void work(async (signal) => {
											const r = await client.POST(`${base}/routines/{id}`, {
												params: { path: { ...params.path, id: s.id } },
												headers,
												signal,
												body: {
													action: s.paused ? "resume" : "pause",
													attempt: crypto.randomUUID(),
												},
											});
											check(r.response);
											if (!signal.aborted)
												setConfirmation(
													s.paused
														? "Daily briefing resumed."
														: "Daily briefing paused.",
												);
											await load(signal);
										})
									}
								>
									{s.paused ? "Resume schedule" : "Pause schedule"}
								</button>
							</div>
							{opened === s.id &&
								(receipt ? (
									<section
										className="daily-edition"
										aria-label="Latest briefing"
									>
										<h5>Latest briefing</h5>
										<small>
											{(
												{
													complete: "Completed",
													partial: receipt.review
														? "Review with notes"
														: "Some sources unavailable",
													failed: "Failed",
													queued: "Queued",
													skipped: "Skipped",
												} as Record<string, string>
											)[receipt.state] ?? receipt.state}{" "}
											· {briefingTime(receipt.created_at, s.zone)}
										</small>
										{receipt.review ? (
											<Suspense fallback={<p>Opening review…</p>}>
												<MorningReview review={receipt.review} />
											</Suspense>
										) : (
											<p className="daily-receipt">
												{receipt.receipt || "Waiting for the worker."}
											</p>
										)}
									</section>
								) : receipt === null ? (
									<p role="status">No runs yet.</p>
								) : (
									busy && <p role="status">Loading result…</p>
								))}
						</article>
					))}
				</>
			)}
			<button type="button" onClick={back} disabled={busy}>
				{morning ? "Back to review" : "Back to briefing"}
			</button>
		</section>
	);
}
