import { useEffect, useRef, useState } from "react";
import "./workspace-tools.css";
import { BookingOffers } from "./BookingOffers";
import { Research } from "./Research";
import { ArrowLeft, ArrowUpRight, Search } from "lucide-react";
import { client, type Session } from "./client";
import type { components } from "./generated/api";

type View = components["schemas"]["WorkflowView"];
type Case = components["schemas"]["WorkflowCase"];
const path = "/api/workspaces/{workspaceId}/integrations/workflows";
const stateNames: Record<string, string> = {
	reserved: "Workspace slot reserved",
	cancelled: "Reservation cancelled",
	prepared: "Awaiting review",
	recorded: "Recorded in Zincc",
	attested: "External confirmation supplied by you",
	withdrawn: "Withdrawn draft",
	checking: "Awaiting provider confirmation",
	verified: "Confirmed by provider",
};

export function Workflows({
	canPublishOffers,
	routes,
	researchSource,
	refresh,
	workspace,
	session,
}: {
	canPublishOffers: boolean;
	routes: string[];
	researchSource: string;
	refresh: () => void;
	workspace: string;
	session: Session;
}) {
	const [view, setView] = useState<View>();
	const formRef = useRef<HTMLFormElement>(null);
	function fill(fields: Record<string, string>) {
		let applied = 0;
		for (const [key, value] of Object.entries(fields)) {
			const input = formRef.current?.elements.namedItem(key);
			if (
				input instanceof HTMLInputElement ||
				input instanceof HTMLTextAreaElement ||
				input instanceof HTMLSelectElement
			) {
				const previous = input.value;
				input.value = value;
				if (input.value === value) applied++;
				else input.value = previous;
			}
		}
		return applied;
	}
	const [assistantNote, setAssistantNote] = useState("");
	const [offerRevision, bumpOffers] = useState(0);
	const [selected, select] = useState("");
	const [filter, setFilter] = useState("");
	const jump = useRef("");
	const [error, setError] = useState("");
	const [filing, setFiling] = useState<{
		id: string;
		value: components["schemas"]["PermitFiling"];
	}>();
	const [price, setPrice] = useState<{
		id: string;
		value: components["schemas"]["PriceAlert"];
	}>();
	const [pending, setPending] = useState(false);
	const [attempt, newAttempt] = useState(() => crypto.randomUUID());
	const [retry, setRetry] = useState(0);
	const [connected, onlyConnected] = useState(false);
	const [queue, setQueue] = useState("recent");
	const [focus, setFocus] = useState("");
	const params = { path: { workspaceId: workspace } };
	const headers = { [session.csrfHeader]: session.csrfToken };
	const [sources, setSources] = useState<
		components["schemas"]["ExpenseSource"][]
	>([]);
	const [receiptNote, setReceiptNote] = useState("");
	useEffect(() => {
		if (selected !== "expenses") return;
		const ctl = new AbortController();
		void client
			.GET(`${path}/expense-sources`, {
				params: { path: { workspaceId: workspace } },
				signal: ctl.signal,
			})
			.then((r) => {
				if (!ctl.signal.aborted) setSources(r.data ?? []);
			})
			.catch(() => {
				if (!ctl.signal.aborted)
					setError("Couldn’t load saved receipt dashboards.");
			});
		return () => ctl.abort();
	}, [selected, workspace]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry reloads the same private case list.
	useEffect(() => {
		const ctl = new AbortController();
		void client
			.GET(path, {
				params: { path: { workspaceId: workspace } },
				signal: ctl.signal,
			})
			.then((r) => {
				if (ctl.signal.aborted) return;
				if (!r.data) throw Error();
				setView(r.data);
			})
			.catch(() => {
				if (!ctl.signal.aborted) setError("Couldn’t load workflow packs.");
			});
		return () => ctl.abort();
	}, [workspace, retry]);
	const pack = view?.catalog.find((p) => p.id === selected);
	const matches =
		view?.catalog.filter(
			(p) =>
				(!connected || !!view.providers[p.id]) &&
				(
					p.name +
					" " +
					p.description +
					" " +
					(view.providers[p.id]?.label ?? "")
				)
					.toLowerCase()
					.includes(filter.trim().toLowerCase()),
		) ?? [];
	function choosePack(id: string, caseId = "") {
		select(id);
		setFocus(caseId);
		jump.current = caseId;
		setAssistantNote("");
		setReceiptNote("");
		setError("");
		setFiling(undefined);
		setPrice(undefined);
		newAttempt(crypto.randomUUID());
	}
	useEffect(() => {
		if (!selected || !jump.current) return;
		document.getElementById("case-" + jump.current)?.focus();
		jump.current = "";
	}, [selected]);
	function saved(item: Case) {
		if (item.pack === "booking") bumpOffers((n) => n + 1);
		setView(
			(v) =>
				v && {
					...v,
					cases: [item, ...v.cases.filter((c) => c.id !== item.id)].slice(
						0,
						100,
					),
				},
		);
		setFocus(item.id);
	}
	async function run(work: () => Promise<void>) {
		if (pending) return;
		setPending(true);
		setError("");
		try {
			await work();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Couldn’t save this change.");
		} finally {
			setPending(false);
		}
	}
	async function change(id: string, action: string, receipt = "") {
		await run(async () => {
			const r = await client.POST(`${path}/{id}`, {
				params: { path: { workspaceId: workspace, id } },
				headers,
				body: { action, receipt },
			});
			if (!r.data)
				throw Error(
					(r.error as { detail?: string } | undefined)?.detail ||
						"Couldn’t update this case. Check access and the confirmation link.",
				);
			saved(r.data);
		});
	}
	const cases = view?.cases.filter((c) => c.pack === selected) ?? [];
	const visibleCases = (view?.cases ?? []).filter(
		(c) =>
			(queue === "recent" || queue === c.state) &&
			[c.fields.reference, c.summary, c.pack]
				.join(" ")
				.toLowerCase()
				.includes(filter.trim().toLowerCase()),
	);
	const target = view?.providers[selected];
	async function deliver(c: Case) {
		if (!target) return;
		await run(async () => {
			const r = await client.POST(`${path}/{id}/delivery`, {
				params: { path: { workspaceId: workspace, id: c.id } },
				headers,
				body: { target, checkOnly: c.state === "checking" },
			});
			if (!r.data) {
				setRetry((n) => n + 1);
				throw Error(
					(r.error as { detail?: string } | undefined)?.detail ||
						"Check the case status before taking another action.",
				);
			}
			saved(r.data);
		});
	}
	return (
		<section className="workflow-packs">
			{error && (
				<p role="alert">
					{error}{" "}
					<button
						type="button"
						onClick={() => {
							setError("");
							setRetry((r) => r + 1);
						}}
					>
						Refresh
					</button>
				</p>
			)}
			{!view && !error && <p role="status">Loading workflow packs…</p>}
			{view && !pack && (
				<div className="workflow-library">
					<label className="library-search">
						<Search size={16} />
						<span className="sr-only">Find a workflow</span>
						<input
							type="search"
							value={filter}
							placeholder="Find a workflow or case…"
							onChange={(e) => setFilter(e.target.value)}
						/>
					</label>
					{view.cases.length > 0 && (
						<section className="recent-work">
							<h3>Continue your work</h3>
							<label>
								Case queue
								<select
									value={queue}
									onChange={(e) => setQueue(e.target.value)}
								>
									<option value="recent">All recent cases</option>
									{Array.from(new Set(view.cases.map((c) => c.state))).map(
										(state) => (
											<option key={state} value={state}>
												{stateNames[state] ?? state} ·{" "}
												{view.cases.filter((c) => c.state === state).length}
											</option>
										),
									)}
								</select>
							</label>
							{!visibleCases.length && (
								<small>No cases match this filter.</small>
							)}
							{visibleCases
								.slice(0, queue === "recent" && !filter ? 3 : 30)
								.map((c) => (
									<button
										type="button"
										key={c.id}
										onClick={() => choosePack(c.pack, c.id)}
									>
										<span>
											<strong>{c.fields.reference || c.summary}</strong>
											<small>
												{view.catalog.find((p) => p.id === c.pack)?.name} ·{" "}
												{stateNames[c.state] ?? c.state}
											</small>
										</span>
										<ArrowUpRight size={16} />
									</button>
								))}
						</section>
					)}
					<header className="library-row">
						<div>
							<strong>Start a workflow</strong>
							<small>
								{matches.length} available · {view.cases.length} recent cases
							</small>
						</div>
						<button
							type="button"
							aria-pressed={connected}
							onClick={() => onlyConnected(!connected)}
						>
							Connected destinations
						</button>
					</header>
					<div className="workflow-choices">
						{matches.map((p) => (
							<button
								type="button"
								data-workflow={p.id}
								aria-label={p.name}
								aria-describedby={
									"description-" + p.id + " destination-" + p.id
								}
								key={p.id}
								onClick={() => choosePack(p.id)}
							>
								<strong>{p.name}</strong>
								<span id={"description-" + p.id}>{p.description}</span>
								<small id={"destination-" + p.id}>
									{view.providers[p.id]?.label ?? "Workspace"} ·{" "}
									{view.cases.filter((c) => c.pack === p.id).length} cases
								</small>
								<ArrowUpRight size={15} />
							</button>
						))}
					</div>
					{!matches.length && (
						<p role="status">
							{view.catalog.length
								? "No matching workflows."
								: "No workflows available in this workspace."}
						</p>
					)}
				</div>
			)}
			{view && pack && (
				<>
					<button
						type="button"
						className="library-back"
						disabled={pending}
						onClick={() => choosePack("")}
					>
						<ArrowLeft size={15} /> All workflows
					</button>
					<label>
						Workflow pack
						<select
							value={selected}
							disabled={pending}
							onChange={(e) => choosePack(e.target.value)}
						>
							{view.catalog.map((p) => (
								<option key={p.id} value={p.id}>
									{p.name}
								</option>
							))}
						</select>
					</label>
					<h3>{pack.name}</h3>
					<p>{pack.description}</p>
					{routes.length > 0 && (
						<details key={"brief-" + pack.id}>
							<summary>Draft fields from a brief</summary>
							<form
								onSubmit={(e) => {
									e.preventDefault();
									const form = new FormData(e.currentTarget);
									void run(async () => {
										setAssistantNote("");
										const r = await client.POST(`${path}/interpret`, {
											params,
											headers,
											body: {
												pack: pack.id,
												route: String(form.get("route")),
												brief: String(form.get("brief")),
											},
										});
										if (!r.data) {
											const messages: Record<number, string> = {
												400: "Check the brief and select an available model.",
												403: "Your access has changed. Refresh the workspace.",
												429: "The draft service is busy. Try again shortly.",
												502: "The model returned an unusable draft. Retry or choose another model.",
												503: "The selected model is unavailable. Try another model.",
												504: "The selected model timed out. Retry or choose another model.",
											};
											throw Error(
												messages[r.response.status] ??
													"Couldn’t get a draft. Check your connection and try again.",
											);
										}
										const applied = fill(r.data);
										const skipped = Object.keys(r.data).length - applied;
										const note = applied
											? `Filled ${applied} ${applied === 1 ? "field" : "fields"} from your brief. Review the values below.`
											: skipped
												? "Your draft was kept."
												: "No values could be matched to your brief. Add specific details or enter the fields below.";
										setAssistantNote(
											skipped
												? `${note} Check dates and listed choices for the remaining values.`
												: note,
										);
									});
								}}
							>
								<label>
									Brief sent to the selected model
									<textarea name="brief" maxLength={4000} required />
								</label>
								<label>
									Model route
									<select name="route" required defaultValue="">
										<option value="">Choose a model</option>
										{routes.map((r) => (
											<option key={r}>{r}</option>
										))}
									</select>
								</label>
								<button type="submit" disabled={pending}>
									Extract draft fields
								</button>
							</form>
						</details>
					)}
					{researchSource &&
						["sales", "support", "recruiting", "paper"].includes(pack.id) && (
							<details key={"research-" + pack.id}>
								<summary>Find public source evidence</summary>
								<Research
									workspace={workspace}
									session={session}
									refresh={refresh}
									source={researchSource}
									onSelectCitation={(url, quote) => {
										fill(
											pack.id === "support" || pack.id === "recruiting"
												? { source: url, evidence: quote }
												: { source: url },
										);
										setAssistantNote(
											"Added the selected public source to this draft.",
										);
									}}
								/>
							</details>
						)}
					{assistantNote && <p role="status">{assistantNote}</p>}
					{pack.id === "permits" && (
						<p>
							<a
								href="https://www.sf.gov/schedule-and-pay-your-inspection"
								target="_blank"
								rel="noreferrer"
							>
								San Francisco inspection instructions
							</a>
						</p>
					)}
					{pack.id === "booking" && (
						<BookingOffers
							workspace={workspace}
							session={session}
							canPublish={canPublishOffers}
							revision={offerRevision}
							choose={(o) => {
								const values = {
									reference: "offer/" + o.id,
									source: `/api/workspaces/${workspace}/integrations/workflows/offers`,
									currency: o.currency,
									quote: o.price,
									itinerary: o.itinerary,
									terms: o.terms,
								};
								for (const [key, value] of Object.entries(values)) {
									const input = formRef.current?.elements.namedItem(key);
									if (
										input instanceof HTMLInputElement ||
										input instanceof HTMLTextAreaElement
									)
										input.value = value;
								}
							}}
						/>
					)}
					<form
						ref={formRef}
						key={pack.id}
						onSubmit={(e) => {
							e.preventDefault();
							const form = e.currentTarget;
							const fields = Object.fromEntries(
								Array.from(new FormData(form), ([key, value]) => [
									key,
									String(value),
								]),
							);
							void run(async () => {
								const r = await client.POST(path, {
									params,
									headers,
									body: { id: attempt, pack: pack.id, fields },
								});
								if (!r.data) {
									const detail = r.error as
										| { detail?: string; message?: string }
										| undefined;
									throw Error(
										detail?.detail ||
											detail?.message ||
											"Check the source, amounts, criteria and required fields.",
									);
								}
								saved(r.data);
								newAttempt(crypto.randomUUID());
								form.reset();
								setReceiptNote("");
							});
						}}
					>
						<fieldset disabled={pending}>
							<legend>Prepare a case</legend>
							{pack.id === "expenses" && sources.length > 0 && (
								<label>
									Import saved receipt dashboard
									<select
										defaultValue=""
										onChange={(e) => {
											const board = sources.find(
												(s) => s.id === e.target.value,
											);
											const form = e.currentTarget.form;
											if (!board || !form) return;
											void run(async () => {
												const r = await client.GET(
													`${path}/expense-sources/{document}/{id}`,
													{
														params: {
															path: {
																workspaceId: workspace,
																document: board.document,
																id: board.id,
															},
														},
													},
												);
												if (!r.data)
													throw Error(
														"Couldn’t calculate this receipt dashboard.",
													);
												const amount = r.data;
												const values = {
													source: `/api/workspaces/${workspace}/knowledge/${board.document}/dashboards/${board.id}/export?revision=${amount.revision}`,
													currency: amount.currency,
													net: amount.total,
													tax: "0",
												};
												for (const [name, value] of Object.entries(values)) {
													const input = form.elements.namedItem(name);
													if (input instanceof HTMLInputElement)
														input.value = value;
												}
												setReceiptNote(
													`Receipt total ${amount.total} ${amount.currency} · page ${amount.page} · revision ${amount.revision}. Adjust the tax split if needed and enter the independent statement charge.`,
												);
											});
										}}
									>
										<option value="">Choose a saved dashboard</option>
										{sources.map((s) => (
											<option key={s.id} value={s.id}>
												{s.name}
											</option>
										))}
									</select>
								</label>
							)}
							{receiptNote && <p role="status">{receiptNote}</p>}
							<label>
								{pack.referenceLabel}
								<input
									required
									name="reference"
									maxLength={160}
									placeholder={pack.example}
								/>
							</label>
							<label>
								Evidence link
								<input
									type={
										["expenses", "booking"].includes(pack.id) ? "text" : "url"
									}
									required
									name="source"
									placeholder="https://"
									maxLength={1024}
								/>
							</label>
							{pack.fields.map((f) => (
								<label key={f.key} htmlFor={"workflow-" + f.key}>
									{f.label}
									{f.type === "choice" ? (
										<select id={"workflow-" + f.key} name={f.key}>
											{f.options.map((o) => (
												<option key={o}>{o}</option>
											))}
										</select>
									) : f.type === "notes" ? (
										<textarea
											id={"workflow-" + f.key}
											name={f.key}
											required
											maxLength={1600}
										/>
									) : (
										<input
											id={"workflow-" + f.key}
											name={f.key}
											required
											type={f.type === "date" ? "date" : "text"}
											inputMode={
												f.type === "decimal"
													? "decimal"
													: f.type === "integer"
														? "numeric"
														: "text"
											}
											maxLength={240}
										/>
									)}
								</label>
							))}
							<button type="submit" className="primary">
								Prepare for review
							</button>
						</fieldset>
					</form>
					<h3>Recent cases</h3>
					{cases.length === 0 && <p>No cases for this pack yet.</p>}
					{cases.map((c) => (
						<details
							key={c.id}
							id={"case-" + c.id}
							tabIndex={-1}
							open={focus === c.id || undefined}
						>
							<summary>
								{c.fields.reference} · {stateNames[c.state]}
							</summary>
							<p>
								<strong>{c.summary}</strong>
							</p>
							<dl>
								{Object.entries(c.fields)
									.filter(([key]) => key !== "reference")
									.map(([key, value]) => (
										<div key={key}>
											<dt>
												{pack.fields.find((f) => f.key === key)?.label ??
													"Evidence link"}
											</dt>
											<dd>
												{key === "source" ? (
													<a href={value} target="_blank" rel="noreferrer">
														Open source
													</a>
												) : (
													value
												)}
											</dd>
										</div>
									))}
							</dl>
							{c.pack === "permits" && (
								<p>
									<button
										type="button"
										disabled={pending}
										onClick={() =>
											void run(async () => {
												setFiling(undefined);
												const r = await client.POST(`${path}/{id}/registry`, {
													params: {
														path: { workspaceId: workspace, id: c.id },
													},
													headers,
												});
												if (!r.data)
													throw Error(
														"Couldn’t confirm this permit in the public San Francisco register.",
													);
												setFiling({ id: c.id, value: r.data });
											})
										}
									>
										Check filing with San Francisco
									</button>{" "}
									{filing?.id === c.id && (
										<a
											href={filing.value.source}
											target="_blank"
											rel="noreferrer"
										>
											Filed {filing.value.filed} · {filing.value.status}
										</a>
									)}
								</p>
							)}
							{c.pack === "paper" && target && (
								<p>
									<button
										type="button"
										disabled={pending}
										onClick={() =>
											void run(async () => {
												setPrice(undefined);
												const r = await client.POST(`${path}/{id}/price`, {
													params: {
														path: { workspaceId: workspace, id: c.id },
													},
													headers,
												});
												if (!r.data)
													throw Error("The latest IEX trade is unavailable.");
												setPrice({ id: c.id, value: r.data });
											})
										}
									>
										Check price alert
									</button>{" "}
									{price?.id === c.id && (
										<span role="status">
											{price.value.outcome} · {price.value.price} USD ·{" "}
											{price.value.observed}
										</span>
									)}
								</p>
							)}
							{c.state === "prepared" && (
								<>
									<button
										type="button"
										disabled={pending}
										onClick={() => void change(c.id, "record")}
									>
										Record in Zincc
									</button>{" "}
									<button
										type="button"
										disabled={pending}
										onClick={() => void change(c.id, "withdraw")}
									>
										Withdraw draft
									</button>
								</>
							)}
							{target && ["recorded", "checking"].includes(c.state) && (
								<section>
									<p>
										{target.label} · {target.destination}
									</p>
									<button
										type="button"
										disabled={pending}
										onClick={() => void deliver(c)}
									>
										{c.state === "checking"
											? "Check provider receipt"
											: target.label}
									</button>
								</section>
							)}
							{c.pack === "booking" &&
								c.fields.reference.startsWith("offer/") &&
								["recorded", "reserved"].includes(c.state) && (
									<button
										type="button"
										disabled={pending}
										onClick={() =>
											void change(
												c.id,
												c.state === "reserved"
													? "cancel-reservation"
													: "reserve",
											)
										}
									>
										{c.state === "reserved"
											? "Cancel workspace reservation"
											: "Reserve one workspace slot"}
									</button>
								)}
							{[
								"recorded",
								"attested",
								"checking",
								"verified",
								"reserved",
								"cancelled",
							].includes(c.state) && (
								<p>
									<a
										href={`/api/workspaces/${workspace}/integrations/workflows/${c.id}/export`}
										download
									>
										Download handoff
									</a>
								</p>
							)}
							{c.state === "recorded" && c.pack !== "paper" && (
								<form
									onSubmit={(e) => {
										e.preventDefault();
										void change(
											c.id,
											"attest",
											String(new FormData(e.currentTarget).get("receipt")),
										);
									}}
								>
									<label>
										External confirmation link
										<input
											required
											type="url"
											name="receipt"
											maxLength={1024}
										/>
									</label>
									<button type="submit" disabled={pending}>
										Record my confirmation
									</button>
								</form>
							)}
							{c.receipt && (
								<a href={c.receipt} target="_blank" rel="noreferrer">
									{c.state === "verified"
										? "View provider receipt"
										: ["reserved", "cancelled"].includes(c.state)
											? "View reservation receipt"
											: "View supplied confirmation"}
								</a>
							)}
						</details>
					))}
				</>
			)}
		</section>
	);
}
