import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Clock3 } from "lucide-react";
import { client, check, type Session } from "./client";
import type { components } from "./generated/api";
import { briefingTime } from "./briefing-time";

type Schema = components["schemas"];
type Props = {
	workspace: string;
	session: Session;
	sources?: Schema["BriefingEntry"][];
	back: () => void;
};
const base = "/api/workspaces/{workspaceId}/integrations";
const providerNames: Record<string, string> = {
	gmail: "Gmail",
	slack: "Slack",
	calendar: "Google Calendar",
};

export function DailyBriefings({ workspace, session, sources, back }: Props) {
	const [directory, setDirectory] =
		useState<Schema["BriefingScheduleDirectory"]>();
	const [editing, setEditing] = useState(!!sources);
	const [name, setName] = useState("Morning briefing");
	const [time, setTime] = useState("08:00");
	const [zone, setZone] = useState(
		() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
	);
	const [error, setError] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [busy, setBusy] = useState(false);
	const [uncertain, setUncertain] = useState(false);
	const [samples, setSamples] = useState(false);
	const [opened, setOpened] = useState("");
	const [receipt, setReceipt] = useState<{
		state: string;
		receipt: string;
		created_at: string;
	} | null>();
	const lifetime = useRef<AbortController | null>(null);
	const working = useRef(false);
	const id = useRef("");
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
	async function work(fn: (signal: AbortSignal) => Promise<void>) {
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
		if (!directory || !sources) return;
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
				version: directory.skill.version,
				digest: directory.skill.digest,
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
		setConfirmation("Daily briefing scheduled.");
		setUncertain(false);
		await load(signal);
	}
	async function latest(schedule: string, signal: AbortSignal) {
		setOpened(schedule);
		setReceipt(undefined);
		const r = await client.GET(`${base}/briefing-schedules/{id}/latest`, {
			params: { path: { ...params.path, id: schedule } },
			signal,
		});
		check(r.response);
		if (!r.data) throw Error();
		if (!signal.aborted) setReceipt(r.data[0] ?? null);
	}
	const compatible = sources?.every((s) =>
		directory?.skill.permissions.includes(s.read.provider),
	);
	const visible =
		directory?.schedules.filter((s) => samples || !s.sample) ?? [];
	return (
		<section className="daily-brief" aria-label="Daily briefings">
			<header>
				<CalendarClock aria-hidden="true" size={22} />
				<h3>{editing ? "Schedule this briefing" : "My daily briefings"}</h3>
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
							.join(", ")}{" "}
						each day. Results appear here while your Zincc server is running.
					</p>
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
					{!compatible && (
						<p role="status">
							The installed reader doesn’t cover all these apps. Review the
							briefing version in Connections and routines.
						</p>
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
													partial: "Some sources unavailable",
													failed: "Failed",
													queued: "Queued",
													skipped: "Skipped",
												} as Record<string, string>
											)[receipt.state] ?? receipt.state}{" "}
											· {briefingTime(receipt.created_at, s.zone)}
										</small>
										<p className="daily-receipt">
											{receipt.receipt || "Waiting for the worker."}
										</p>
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
				Back to briefing
			</button>
		</section>
	);
}
