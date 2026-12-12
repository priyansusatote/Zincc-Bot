import { useEffect, useRef, useState } from "react";
import "./workspace-tools.css";
import { ToolLauncher } from "./ToolLauncher";
import { client, type Session } from "./client";
import type { components } from "./generated/api";

export function Research({
	workspace,
	session,
	refresh,
	source,
	onSelectCitation,
	initialQuery = "",
}: {
	workspace: string;
	session: Session;
	refresh: () => void;
	source: string;
	onSelectCitation?: (url: string, quote: string) => void;
	initialQuery?: string;
}) {
	const [saved, collect] = useState<
		components["schemas"]["ResearchAnswer"]["citations"]
	>([]);
	const [query, setQuery] = useState(initialQuery);
	const [fresh, setFresh] = useState(false);
	const [result, setResult] =
		useState<components["schemas"]["ResearchAnswer"]>();
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const active = useRef<AbortController | null>(null);
	useEffect(() => () => active.current?.abort(), []);
	async function search() {
		if (active.current || !query.trim() || query.trim().length > 300) return;
		const controller = new AbortController();
		active.current = controller;
		setBusy(true);
		setMessage("");
		setResult(undefined);
		try {
			const { data, response } = await client.POST(
				"/api/workspaces/{workspaceId}/research",
				{
					params: { path: { workspaceId: workspace } },
					body: { query: query.trim(), fresh },
					headers: { [session.csrfHeader]: session.csrfToken },
					signal: controller.signal,
				},
			);
			if (controller.signal.aborted) return;
			if (response.status === 401 || response.status === 404) {
				refresh();
				return;
			}
			if (!response.ok || !data) {
				setMessage(
					response.status === 403
						? "Public research is unavailable in this session."
						: response.status === 429
							? "Research is busy. Try again shortly."
							: "Search is unavailable. Try again.",
				);
				return;
			}
			if (
				!Array.isArray(data.citations) ||
				![data.discovered, data.attempted, data.fetched].every(
					(n) => Number.isInteger(n) && n >= 0,
				) ||
				!data.citations.every(
					(e) =>
						typeof e.quote === "string" &&
						typeof e.title === "string" &&
						[e.finalUrl, e.requestedUrl].every(
							(url) => typeof url === "string" && url.startsWith("https://"),
						),
				)
			) {
				setMessage("Couldn’t read the search results.");
				return;
			}
			setResult(data);
		} catch {
			if (!controller.signal.aborted)
				setMessage("Couldn’t reach public research.");
		} finally {
			active.current = null;
			if (!controller.signal.aborted) setBusy(false);
		}
	}
	return (
		<section aria-label="Research sources" className="research-desk">
			<header className="library-row">
				<div>
					<strong>Source collection</strong>
					<small>
						{saved.length} saved in this tab · cleared when you leave
					</small>
				</div>
				<button
					type="button"
					disabled={!saved.length}
					onClick={() => {
						const link = document.createElement("a");
						link.href = URL.createObjectURL(
							new Blob(
								[
									saved
										.map((item, i) =>
											[
												i + 1 + ". " + item.title,
												item.quote,
												item.finalUrl,
												item.observedAt,
											].join("\n"),
										)
										.join("\n\n"),
								],
								{ type: "text/plain" },
							),
						);
						link.download = "zincc-sources.txt";
						link.click();
						setTimeout(() => URL.revokeObjectURL(link.href), 1000);
					}}
				>
					Export sources
				</button>
			</header>
			{!!saved.length && (
				<details>
					<summary>Review saved passages</summary>
					{saved.map((e) => (
						<article key={e.finalUrl}>
							<strong>{e.title}</strong>
							<blockquote>{e.quote}</blockquote>
							<button
								type="button"
								onClick={() => collect(saved.filter((item) => item !== e))}
							>
								Remove passage
							</button>
						</article>
					))}
				</details>
			)}
			<ToolLauncher
				session={session}
				workspace={workspace}
				initial={query}
				research
			/>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					void search();
				}}
			>
				<label>
					Search {source}
					<input
						maxLength={300}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						required
					/>
				</label>
				<small>Only these search terms are sent to {source}.</small>
				<label>
					<input
						type="checkbox"
						checked={fresh}
						onChange={(e) => setFresh(e.target.checked)}
					/>{" "}
					Fetch fresh pages
				</label>
				{query.trim().length > 300 && (
					<p role="alert">Shorten your search to 300 characters.</p>
				)}
				<button
					type="submit"
					disabled={busy || !query.trim() || query.trim().length > 300}
				>
					{busy ? "Searching…" : "Search sources"}
				</button>
			</form>
			{message && <p role="alert">{message}</p>}
			{result && (
				<section aria-label="Research results">
					<p role="status">
						Read {result.fetched} of {result.discovered} discovered pages.
						Attempted {result.attempted}.
					</p>
					{!result.citations.length && (
						<p>No supporting passage found in the pages read.</p>
					)}
					{result.citations.map((e) => (
						<figure key={e.finalUrl}>
							<blockquote>{e.quote}</blockquote>
							<figcaption>
								<a href={e.finalUrl} target="_blank" rel="noreferrer">
									{e.title}
								</a>{" "}
								· {e.cached ? "Cached" : "Fetched"} ·{" "}
								<time dateTime={e.observedAt}>
									{new Date(e.observedAt).toLocaleString()}
								</time>
								{e.requestedUrl !== e.finalUrl && (
									<>
										{" "}
										·{" "}
										<a href={e.requestedUrl} target="_blank" rel="noreferrer">
											Originally requested page
										</a>
									</>
								)}
							</figcaption>
							<button
								type="button"
								disabled={
									saved.some((s) => s.finalUrl === e.finalUrl) ||
									saved.length >= 30
								}
								onClick={() => collect([...saved, e])}
							>
								{saved.some((s) => s.finalUrl === e.finalUrl)
									? "Saved"
									: "Save passage"}
							</button>
							{onSelectCitation && (
								<button
									type="button"
									onClick={() => onSelectCitation(e.finalUrl, e.quote)}
								>
									Use this evidence
								</button>
							)}
						</figure>
					))}
				</section>
			)}
		</section>
	);
}
