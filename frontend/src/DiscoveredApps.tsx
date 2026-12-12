import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ToolActivity } from "./ToolActivity";
import { ApiError, check, client, type Session } from "./client";
import { FeedResult } from "./FeedResult";
import { SourceBriefing } from "./SourceBriefing";
import { AssigneePrompt, IssueList, IssuePreview } from "./GithubIssues";
import type { components } from "./generated/api";

type Schema = components["schemas"];
const Desk = lazy(() => import("./ToolDesk"));
const MorningSetup = lazy(() => import("./MorningSetup"));
type Target = Schema["DiscoveryTarget"];
type Request = { question: string; route: string; attempt: string };
type Outcome =
	| { kind: "morning"; targets: Target[]; request: Request }
	| { kind: "choose"; targets: Target[]; request: Request }
	| {
			kind: "github";
			target: Target;
			request: Request;
			answer: Schema["GithubAnswer"];
	  }
	| { kind: "feed"; result: Schema["ChatRead"] }
	| { kind: "catalog" | "plan"; route: string; toolkit?: string }
	| { kind: "notice"; text: string };
const base = "/api/workspaces/{workspaceId}/integrations";
const names: Record<string, string> = {
	github: "GitHub",
	gmail: "Gmail",
	calendar: "Calendar",
	slack: "Slack",
};

export function useDiscoveredApps(
	workspaceId: string,
	session: Session,
	active: boolean,
	connect: () => void,
	routes: string[],
	assignGoal?: (goal: string) => void,
) {
	const [card, setCard] = useState<Outcome>();
	const [progress, setProgress] = useState("");
	const [prompt, setPrompt] = useState("");
	const [calls, setCalls] = useState<string[]>([]);
	const [error, setError] = useState("");
	const controller = useRef<AbortController | null>(null);
	const last = useRef<Request | null>(null);
	useEffect(() => () => controller.current?.abort(), []);
	useEffect(() => {
		if (active) return;
		controller.current?.abort();
		setCard(undefined);
		setProgress("");
		setCalls([]);
		setError("");
	}, [active]);
	const params = { path: { workspaceId } };
	const headers = { [session.csrfHeader]: session.csrfToken };

	async function work(
		label: string,
		action: (signal: AbortSignal) => Promise<void>,
	) {
		if (controller.current) return;
		const ctl = new AbortController();
		controller.current = ctl;
		setCalls([]);
		setProgress(label);
		setError("");
		try {
			await action(ctl.signal);
		} catch (e) {
			if (ctl.signal.aborted) return;
			const status = e instanceof ApiError ? e.status : 0;
			setError(
				status === 409 || status === 404
					? "The connection changed or needs a sync. Check Connections and try again."
					: status === 401 || status === 403
						? "Access expired. Check your workspace and sign in again."
						: status === 429 || status === 504
							? "The model is busy or timed out. Retry or choose another route."
							: status === 400
								? "Check the model and the request length for this app."
								: "Couldn’t confirm the app response. Retry, choose another route, or switch to chat only.",
			);
		} finally {
			controller.current = null;
			if (!ctl.signal.aborted) setProgress("");
		}
	}

	async function execute(target: Target, req: Request, signal: AbortSignal) {
		setCalls((steps) => [
			...steps,
			(names[target.provider] ?? target.provider) + " · " + target.label,
		]);
		setProgress(
			"Checking " + (names[target.provider] ?? target.provider) + "…",
		);
		if (target.provider === "github") {
			const r = await client.POST(`${base}/github/ask`, {
				params,
				headers,
				signal,
				body: {
					attempt: req.attempt,
					request: req.question,
					route: req.route,
					target: target.id,
				},
			});
			check(r.response);
			if (!r.data) throw Error();
			if (!signal.aborted)
				setCard({ kind: "github", target, request: req, answer: r.data });
		} else {
			const r = await client.POST(`${base}/chat-read`, {
				params,
				headers,
				signal,
				body: { question: req.question, feed: target.id, route: req.route },
			});
			check(r.response);
			if (!r.data) throw Error();
			if (!signal.aborted) setCard({ kind: "feed", result: r.data });
		}
	}

	async function discover(
		question: string,
		route: string,
		prior?: string | null,
	) {
		let assistance: string | undefined;
		let handled = true;
		let delivered = false;
		await work("Finding the right app…", async (signal) => {
			setPrompt(question);
			setCard(undefined);
			if (
				card?.kind === "github" &&
				card.answer.needsAssignee &&
				/^@[a-z0-9-]{1,39}$/i.test(question.trim())
			) {
				await execute(
					card.target,
					{
						question: "open issues assigned to " + question.trim(),
						route,
						attempt: crypto.randomUUID(),
					},
					signal,
				);
				delivered = !signal.aborted;
				return;
			}
			setCalls(["Find available apps"]);
			const r = await client.POST(`${base}/chat-discovery`, {
				params,
				headers,
				signal,
				body: {
					question,
					route,
					previousAssistance:
						!card && prior === "weather" ? "weather" : undefined,
					previousTarget: card?.kind === "github" ? card.target.id : undefined,
				},
			});
			check(r.response);
			if (signal.aborted) return;
			if (!r.data) throw Error();
			if (r.data.kind === "catalog" || r.data.kind === "plan") {
				setCard({
					kind: r.data.kind,
					route,
					toolkit: r.data.toolkit ?? undefined,
				});
				return;
			}
			if (
				["weather", "inventory", "research", "analysis", "chat"].includes(
					r.data.kind,
				)
			) {
				if (r.data.kind !== "chat") assistance = r.data.kind;
				setCalls([]);
				setCard(undefined);
				handled = false;
				return;
			}
			if (r.data.kind === "unavailable") {
				setCard({
					kind: "notice",
					text: "This request needs an app that is unavailable in this workspace.",
				});
				delivered = true;
				return;
			}
			const targets = r.data.targets;
			if (r.data.kind === "morning") {
				setCard({
					kind: "morning",
					targets,
					request: { question, route, attempt: crypto.randomUUID() },
				});
				delivered = true;
				return;
			}
			if (!targets.length) throw Error();
			const req =
				last.current?.question === question && last.current.route === route
					? last.current
					: { question, route, attempt: crypto.randomUUID() };
			last.current = req;
			if (targets.length === 1 && targets[0].ready && !targets[0].sample) {
				await execute(targets[0], req, signal);
			} else {
				setCard({ kind: "choose", targets, request: req });
			}
			delivered = !signal.aborted;
		});
		return { handled, delivered, assistance };
	}

	const proposal = card?.kind === "github" ? card.answer.proposal : undefined;
	const visible = !!card || !!progress || !!error;
	const output = visible && (
		<div className="tool-exchange">
			{card?.kind !== "morning" && <div className="user-message">{prompt}</div>}
			{(progress || calls.length > 0) && (
				<ToolActivity calls={calls} progress={progress} uncertain={!!error} />
			)}
			{error && <p role="alert">{error}</p>}
			{card && (
				<section className="chat-apps" aria-label="Connected app response">
					{(card.kind === "catalog" || card.kind === "plan") && (
						<Suspense fallback="Opening actions…">
							<Desk
								workspace={workspaceId}
								session={session}
								initial={prompt}
								toolkit={card.toolkit}
								route={card.route}
								plan={card.kind === "plan"}
								match
								close={() => {
									setCard(undefined);
									setCalls([]);
								}}
							/>
						</Suspense>
					)}
					{card.kind === "notice" && <p>{card.text}</p>}
					{card.kind === "morning" && (
						<Suspense fallback={<p role="status">Opening morning agent…</p>}>
							<MorningSetup
								key={card.request.attempt}
								workspace={workspaceId}
								session={session}
								initialRoute={card.request.route}
								routes={routes}
								targets={card.targets}
								question={card.request.question}
								connect={connect}
							/>
						</Suspense>
					)}
					{card.kind === "choose" &&
						(new Set(card.targets.map((t) => t.provider)).size > 1 &&
						card.targets.every((t) =>
							["slack", "calendar", "gmail"].includes(t.provider),
						) ? (
							<>
								<SourceBriefing
									assignGoal={assignGoal}
									workspace={workspaceId}
									session={session}
									targets={card.targets}
								/>
							</>
						) : (
							<>
								<strong>Choose the account for this request</strong>
								{card.targets.map((t) => (
									<button
										key={t.id}
										type="button"
										disabled={!!progress || !t.ready}
										onClick={() =>
											void work("Reading…", (signal) =>
												execute(t, card.request, signal),
											)
										}
									>
										{names[t.provider]} · {t.label}
										{t.sample ? " · sample" : ""}
										{t.ready ? "" : " · sync required"}
									</button>
								))}
							</>
						))}
					{card.kind === "feed" && (
						<>
							<FeedResult result={card.result} />
						</>
					)}
					{card.kind === "github" &&
						(card.answer.needsAssignee ? (
							<AssigneePrompt
								busy={!!progress}
								submit={(question) =>
									void work("Reading assigned issues…", (signal) =>
										execute(
											card.target,
											{
												question,
												route: card.request.route,
												attempt: crypto.randomUUID(),
											},
											signal,
										),
									)
								}
							/>
						) : card.answer.message ? (
							<p>{card.answer.message}</p>
						) : proposal ? (
							<IssuePreview
								proposal={proposal}
								busy={!!progress}
								approve={() =>
									void work("Submitting approved issue…", async (signal) => {
										setCalls([
											"Create approved GitHub issue · " + proposal.repository,
										]);
										const r = await client.POST(`${base}/github/approve/{id}`, {
											params: { path: { workspaceId, id: proposal.id } },
											headers,
											signal,
										});
										check(r.response);
										if (!r.data) throw Error();
										if (!signal.aborted)
											setCard({
												...card,
												answer: { ...card.answer, proposal: r.data },
											});
									})
								}
							/>
						) : (
							<IssueList
								repository={card.target.label}
								assignee={card.answer.assignee}
								kind={card.answer.kind}
								issues={card.answer.issues}
							/>
						))}
				</section>
			)}
		</div>
	);
	return {
		discover,
		output,
		morning: card?.kind === "morning",
		visible,
		busy: !!progress,
		reset: () => {
			setCard(undefined);
			setCalls([]);
			setError("");
			last.current = null;
		},
	};
}
