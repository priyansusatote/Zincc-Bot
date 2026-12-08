import { useEffect, useRef, useState } from "react";
import { CalendarDays, Mail, MessagesSquare } from "lucide-react";
import { client, type Session } from "./client";
import type { components } from "./generated/api";
import { DailyBriefings } from "./DailyBriefings";

type Schema = components["schemas"];
const providers = {
	gmail: { name: "Gmail", icon: Mail },
	calendar: { name: "Google Calendar", icon: CalendarDays },
	slack: { name: "Slack", icon: MessagesSquare },
};
export function SourceBriefing({
	workspace,
	session,
	targets,
	browseSamples = false,
	initialSchedules = false,
	assignGoal,
}: {
	workspace: string;
	session: Session;
	targets: Schema["DiscoveryTarget"][];
	browseSamples?: boolean;
	initialSchedules?: boolean;
	assignGoal?: (goal: string) => void;
}) {
	const [selected, select] = useState<string[]>([]);
	const [includeSamples, setIncludeSamples] = useState(false);
	const [screen, setScreen] = useState<"read" | "schedules" | "create">(
		initialSchedules ? "schedules" : "read",
	);
	const [entries, setEntries] = useState<Schema["BriefingEntry"][]>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	async function read() {
		if (pending.current || !selected.length) return;
		const ctl = new AbortController();
		pending.current = ctl;
		setBusy(true);
		setEntries(undefined);
		setError("");
		try {
			const r = await client.POST(
				"/api/workspaces/{workspaceId}/integrations/chat-briefing",
				{
					params: { path: { workspaceId: workspace } },
					headers: { [session.csrfHeader]: session.csrfToken },
					body: { feeds: selected },
					signal: ctl.signal,
				},
			);
			if (ctl.signal.aborted) return;
			if (r.response.ok && r.data) setEntries(r.data);
			else
				setError(
					r.response.status === 409
						? "A selected account needs a fresh sync. Open Connections and routines to sync it."
						: [403, 404].includes(r.response.status)
							? "Access to a selected account changed. Refresh your accounts and choose again."
							: "Couldn’t load this briefing. Try again.",
				);
		} catch {
			if (!ctl.signal.aborted)
				setError("The briefing was interrupted. Try again.");
		} finally {
			pending.current = null;
			if (!ctl.signal.aborted) setBusy(false);
		}
	}
	if (screen !== "read")
		return (
			<DailyBriefings
				workspace={workspace}
				session={session}
				sources={screen === "create" ? entries : undefined}
				back={() => setScreen("read")}
			/>
		);
	return (
		<section className="source-briefing" aria-label="Source briefing">
			<div className="briefing-title">
				<h3>Source briefing</h3>
				<button
					type="button"
					disabled={busy}
					onClick={() => setScreen("schedules")}
				>
					My daily briefings
				</button>
			</div>
			<p>
				Choose up to six accounts. Read the three most recent synced items from
				each, privately in Zincc.
			</p>
			{!targets.length && (
				<p>Connect Gmail, Google Calendar or Slack to build a briefing.</p>
			)}
			{browseSamples && targets.some((t) => t.sample) && (
				<label className="sample-toggle">
					<input
						type="checkbox"
						checked={includeSamples}
						disabled={busy}
						onChange={(e) => {
							setIncludeSamples(e.target.checked);
							select((old) =>
								old.filter((id) =>
									targets.some((t) => t.id === id && !t.sample),
								),
							);
							setEntries(undefined);
							setError("");
						}}
					/>
					Show sample accounts
				</label>
			)}
			{browseSamples &&
				targets.length > 0 &&
				targets.every((t) => t.sample) &&
				!includeSamples && (
					<p>Connect your own account or explore a sample briefing.</p>
				)}
			<div className="briefing-sources">
				{targets
					.filter((t) => !browseSamples || includeSamples || !t.sample)
					.map((t) => {
						const provider = providers[t.provider as keyof typeof providers];
						const Icon = provider?.icon ?? Mail;
						const checked = selected.includes(t.id);
						return (
							<label key={t.id} className="briefing-source">
								<Icon size={18} aria-hidden="true" />
								<span>
									<strong>{t.label}</strong>
									<small>
										{provider?.name ?? t.provider}
										{t.sample ? " · sample" : ""}
										{!t.ready ? " · needs sync" : ""}
									</small>
								</span>
								<input
									type="checkbox"
									checked={checked}
									disabled={
										busy || !t.ready || (!checked && selected.length >= 6)
									}
									onChange={() => {
										setEntries(undefined);
										setError("");
										select((old) =>
											checked
												? old.filter((id) => id !== t.id)
												: [...old, t.id],
										);
									}}
								/>
							</label>
						);
					})}
			</div>
			<button
				type="button"
				disabled={busy || !selected.length}
				onClick={() => void read()}
			>
				{busy ? "Reading sources…" : "Build briefing"}
			</button>
			{error && <p role="alert">{error}</p>}
			{entries && (
				<section className="briefing-results" aria-label="Briefing results">
					{entries.length <= 4 ? (
						<button
							type="button"
							className="action-primary"
							onClick={() => setScreen("create")}
						>
							Make this daily
						</button>
					) : (
						<p>
							Daily briefings support four accounts. Select up to four and
							rebuild to schedule this result.
						</p>
					)}
					<p role="status">
						{entries.reduce((n, e) => n + e.read.items.length, 0)} items across{" "}
						{entries.length} {entries.length === 1 ? "account" : "accounts"}
					</p>
					{entries.map(({ feed, read }) => (
						<article key={feed}>
							<h4>{read.label}</h4>
							<small>
								{providers[read.provider as keyof typeof providers]?.name ??
									read.provider}
								{read.fixture ? " · sample" : ""} · Synced{" "}
								{new Date(read.syncedAt ?? "").toLocaleString()}
							</small>
							{read.items.length ? (
								<ul>
									{read.items.map((item, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: source snapshots can contain identical stamps and titles.
										<li key={i}>
											<span>{item.summary}</span>
											{assignGoal && (
												<button
													type="button"
													className="brief-follow"
													aria-label={"Delegate follow-up: " + item.summary}
													onClick={() =>
														assignGoal(
															"Follow up on this item from " +
																read.label +
																(read.fixture ? " (sample)" : "") +
																".\n\n" +
																item.summary,
														)
													}
												>
													Delegate follow-up
												</button>
											)}
										</li>
									))}
								</ul>
							) : (
								<p>No recent items in this account.</p>
							)}
						</article>
					))}
				</section>
			)}
		</section>
	);
}
