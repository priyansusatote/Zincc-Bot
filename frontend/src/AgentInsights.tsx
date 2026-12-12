import { useState } from "react";
import type { components } from "./generated/api";
import { client, check, type Session } from "./client";
type S = components["schemas"];
type Props = { session: Session; workspace: string; run: S["AgentRun"] };
const memory = "/api/workspaces/{workspaceId}/agents/memory";
export function Recall({
	session,
	workspace,
	goal,
	disabled,
	insert,
}: {
	workspace: string;
	session: Session;
	goal: string;
	disabled: boolean;
	insert: (fact: string) => void;
}) {
	const [notes, set] = useState<S["MemoryNote"][]>([]);
	const [error, fail] = useState("");
	const [method, mark] = useState("");
	const [busy, lock] = useState(false);
	async function recall(semantic = false) {
		if (busy) return;
		lock(true);
		mark("");
		fail("");
		set([]);
		try {
			if (semantic) {
				const r = await client.POST(
					"/api/workspaces/{workspaceId}/agents/memory/search",
					{
						params: { path: { workspaceId: workspace } },
						body: { query: goal },
						headers: { [session.csrfHeader]: session.csrfToken },
					},
				);
				check(r.response);
				if (!r.data) throw Error();
				set(r.data.notes);
				mark(
					r.data.method === "hybrid"
						? "Local semantic + keyword matches"
						: r.data.method === "empty"
							? "No saved notes"
							: "Worker unavailable · keyword results",
				);
				if (!r.data.notes.length) fail("No matching notes.");
				return;
			}
			const r = await client.GET(memory, {
				params: { path: { workspaceId: workspace } },
			});
			check(r.response);
			const words = new Set(
				goal.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [],
			);
			const score = (note: S["MemoryNote"]) =>
				Array.from(words).reduce(
					(n, w) =>
						n +
						(note.topic.toLowerCase().includes(w)
							? 4
							: note.fact.toLowerCase().includes(w)
								? 2
								: 0),
					0,
				);
			const list = (r.data ?? []).sort((a, b) => score(b) - score(a));
			set(list);
			if (!list.length) fail("Save a note from a completed reply first.");
		} catch {
			fail("Could not open private memory.");
		} finally {
			lock(false);
		}
	}
	return (
		<details
			className="recall-drawer"
			onToggle={(e) => {
				if (e.currentTarget.open) void recall();
			}}
		>
			<summary>Private memory</summary>
			<small>
				Search by meaning uses your draft and notes in the local worker. Adding
				a note prepares a one-off draft.
			</small>
			<button
				type="button"
				disabled={busy || !goal.trim() || goal.length > 2000}
				onClick={() => void recall(true)}
			>
				Search by meaning
			</button>
			<small role="status">{busy ? "Searching…" : method + " " + error}</small>
			{notes.map((n) => (
				<button
					key={n.id}
					type="button"
					disabled={disabled}
					onClick={(e) => {
						insert(n.fact);
						e.currentTarget.closest("details")?.removeAttribute("open");
					}}
				>
					<strong>{n.topic}</strong> {n.fact}
				</button>
			))}
		</details>
	);
}
export function ReviewAnswer({ workspace, session, run }: Props) {
	const [busy, lock] = useState(false);
	const [notice, say] = useState("");
	const [grade, set] = useState<S["AnswerAssessment"]>();
	const headers = { [session.csrfHeader]: session.csrfToken };
	const params = { path: { workspaceId: workspace } };
	const canGrade =
		!run.receipt &&
		!run.observation &&
		["model", "auto-team", "thread", "compact", "fresh"].includes(run.mode);
	return (
		<details className="answer-review">
			<summary>{canGrade ? "Evaluate or remember" : "Remember"}</summary>
			{canGrade && (
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						if (busy) return;
						const criterion = String(
							new FormData(e.currentTarget).get("criterion"),
						);
						lock(true);
						say("");
						set(undefined);
						try {
							const r = await client.POST(
								"/api/workspaces/{workspaceId}/agents/runs/{id}/evaluate",
								{
									params: { path: { workspaceId: workspace, id: run.id } },
									headers,
									body: { criterion },
								},
							);
							check(r.response);
							set(r.data);
						} catch {
							say(
								"No verified assessment. The model must quote the answer exactly.",
							);
						} finally {
							lock(false);
						}
					}}
				>
					<label>
						What makes a good answer?
						<input
							required
							name="criterion"
							maxLength={500}
							defaultValue="Addresses the goal and identifies important assumptions."
						/>
					</label>
					<small>
						Sends this goal, reply and criterion to the original route for a
						second opinion. A model can misjudge its own work.
					</small>
					<button type="submit" disabled={busy}>
						Evaluate answer
					</button>
					{grade && (
						<article>
							<strong>{grade.verdict}</strong>
							<blockquote>{grade.evidence}</blockquote>
							<p>{grade.reason}</p>
							<p>{grade.improvement}</p>
						</article>
					)}
				</form>
			)}
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					if (busy) return;
					const fields = new FormData(e.currentTarget);
					lock(true);
					say("");
					try {
						const r = await client.POST(memory, {
							params,
							headers,
							body: {
								id: crypto.randomUUID(),
								expectedVersion: 0,
								sourceId: run.id,
								topic: String(fields.get("topic")),
								fact: String(fields.get("fact")),
							},
						});
						check(r.response);
						say("Saved to private memory.");
					} catch {
						say(
							"Could not save. Check the topic or edit the existing note in Agents and runs.",
						);
					} finally {
						lock(false);
					}
				}}
			>
				<label>
					Memory topic
					<input required name="topic" maxLength={80} />
				</label>
				<label>
					Keep this detail
					<textarea
						name="fact"
						required
						maxLength={600}
						placeholder="Write a short fact to retain from this reply."
					/>
				</label>
				<button type="submit" disabled={busy}>
					Save private note
				</button>
			</form>
			{notice && <small role="status">{notice}</small>}
		</details>
	);
}
