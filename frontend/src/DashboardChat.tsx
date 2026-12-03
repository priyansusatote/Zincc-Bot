import { useEffect, useRef, useState } from "react";
import { client, type Session } from "./client";
import type { components } from "./generated/api";
export type DashboardAttachment = {
	document: string;
	dashboard: string;
	name: string;
	revision: number;
};
type Answer = components["schemas"]["DashboardAnswer"];
export type DashboardPointer = Omit<DashboardAttachment, "name"> & {
	workspace: string;
	accountLabel: string;
};

export function DashboardChat({
	attachment,
	workspace,
	session,
	routes,
	close,
}: {
	attachment: DashboardAttachment;
	workspace: string;
	session: Session;
	routes: string[];
	close: () => void;
}) {
	const [question, setQuestion] = useState("");
	const [route, setRoute] = useState(routes.length === 1 ? routes[0] : "");
	const [turn, setTurn] = useState<{ question: string; answer: Answer }>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [obsolete, setObsolete] = useState(false);
	const pending = useRef<AbortController | null>(null);
	useEffect(() => () => pending.current?.abort(), []);
	async function ask() {
		if (pending.current || !route || !question.trim() || obsolete) return;
		const ctl = new AbortController();
		pending.current = ctl;
		setBusy(true);
		setError("");
		setTurn(undefined);
		try {
			const { response, data } = await client.POST(
				"/api/workspaces/{workspaceId}/knowledge/{doc}/dashboards/{id}/ask",
				{
					params: {
						path: {
							workspaceId: workspace,
							doc: attachment.document,
							id: attachment.dashboard,
						},
					},
					headers: { [session.csrfHeader]: session.csrfToken },
					body: {
						revision: attachment.revision,
						question: question.trim(),
						route,
					},
					signal: ctl.signal,
				},
			);
			if (ctl.signal.aborted) return;
			if (!response.ok || !data) {
				if ([401, 403, 404, 409].includes(response.status)) {
					setObsolete(true);
					setError(
						"This saved view changed or access ended. Open the dashboard again to choose a current revision.",
					);
				} else
					setError(
						response.status === 422
							? "Review the dashboard’s saved units and filters."
							: response.status === 429
								? "The service is busy. Retry or select another model."
								: "Couldn’t interpret the question. Retry or choose another model.",
					);
				return;
			}
			setTurn({ question: question.trim(), answer: data });
			setQuestion("");
		} catch {
			if (!ctl.signal.aborted)
				setError("Couldn’t reach the workbench. Try again.");
		} finally {
			if (!ctl.signal.aborted) {
				pending.current = null;
				setBusy(false);
			}
		}
	}
	const summary = turn?.answer.summary;
	const headline =
		summary && turn
			? {
					summary: `${summary.total} ${summary.unit}`,
					source: `Page ${summary.page}`,
					filter:
						summary.selected === null
							? "All rows"
							: `Filter: ${summary.selected || "(empty cell)"}`,
					rows: `${summary.rows} included rows`,
					missing: `${summary.missing} missing values`,
					unsupported: "",
				}[turn.answer.intent]
			: "";
	return (
		<section className="dashboard-chat" aria-label="Dashboard chat">
			<header>
				<div>
					<small>Saved dashboard · revision {attachment.revision}</small>
					<h2>{attachment.name}</h2>
				</div>
				<button type="button" className="secondary" onClick={close}>
					Detach dashboard
				</button>
			</header>
			<div className="dashboard-exchange" aria-live="polite">
				{turn && (
					<>
						<p className="user-message">{turn.question}</p>
						{summary ? (
							<article>
								<h3>{headline}</h3>
								<p>
									{summary.selected === null
										? "All rows"
										: `Filter: ${summary.selected || "(empty cell)"}`}{" "}
									· {summary.rows} included rows · {summary.missing} missing
									values
								</p>
								<p>
									Calculated from saved revision {summary.revision}.{" "}
									<a
										href={`/api/workspaces/${workspace}/knowledge/${attachment.document}/source`}
									>
										Download source PDF
									</a>{" "}
									· page {summary.page}
								</p>
								<small>Question interpreted by {turn.answer.route}</small>
							</article>
						) : (
							<p>
								This view answers questions about the saved total, filter, row
								counts and source page.
							</p>
						)}
					</>
				)}
				{error && <p role="alert">{error}</p>}
				{busy && <p role="status">Checking the saved dashboard…</p>}
			</div>
			<form
				className="composer"
				onSubmit={(e) => {
					e.preventDefault();
					void ask();
				}}
			>
				<label htmlFor="dashboard-question">Ask about the saved figures</label>
				<textarea
					id="dashboard-question"
					value={question}
					onChange={(e) => setQuestion(e.target.value)}
					disabled={busy || obsolete}
					maxLength={2000}
					placeholder="What’s the total for this filter, and which page supports it?"
				/>
				<div className="compose-tools">
					<label>
						Model route{" "}
						<select
							value={route}
							disabled={busy || obsolete}
							onChange={(e) => setRoute(e.target.value)}
						>
							<option value="">Choose a model</option>
							{routes.map((r) => (
								<option key={r}>{r}</option>
							))}
						</select>
					</label>
					<button
						type="submit"
						className="primary"
						disabled={!route || !question.trim() || busy || obsolete}
					>
						Ask dashboard
					</button>
				</div>
			</form>
			<small>
				The selected model receives your question. Zincc calculates the figures
				privately.
			</small>
		</section>
	);
}
