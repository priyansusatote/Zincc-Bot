import { useState } from "react";
import type { components } from "./generated/api";

type Review = components["schemas"]["MorningReview"];

function Reply({ draft }: { draft: string }) {
	const [text, setText] = useState(draft);
	const [status, setStatus] = useState("");
	return (
		<details className="review-reply">
			<summary>Review draft</summary>
			<label>
				Suggested reply
				<textarea
					rows={3}
					value={text}
					onChange={(e) => {
						setText(e.target.value);
						setStatus("");
					}}
				/>
			</label>
			<button
				type="button"
				disabled={!text.trim()}
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(text);
						setStatus("Copied. Send from the source app.");
					} catch {
						setStatus("Select the reply and copy it manually.");
					}
				}}
			>
				Copy reviewed reply
			</button>
			<small role="status">{status}</small>
		</details>
	);
}

export default function MorningReview({ review }: { review: Review }) {
	const actions = review.items.filter((item) => item.reason);
	const rest = review.items.filter((item) => !item.reason);
	const urgent = actions.filter((item) => item.urgent).length;
	return (
		<section className="morning-review" aria-label="Morning review">
			{review.notices.map((note) => (
				<p key={note} role="status">
					{note}
				</p>
			))}
			{actions.length > 0 && (
				<h4>
					{urgent ? urgent + " urgent · " : ""}
					{actions.length} suggested follow-up{actions.length === 1 ? "" : "s"}
				</h4>
			)}
			{actions.map(({ item, reason, urgent, draft }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: items with identical subjects can occur in the same immutable review.
				<article key={index} data-urgent={urgent}>
					<small>
						{urgent && <strong>Urgent · </strong>}
						{item.provider} · {item.source}
						{item.sample ? " · sample" : ""}
					</small>
					<h5>
						{item.url ? (
							<a href={item.url} target="_blank" rel="noreferrer">
								{item.summary}
							</a>
						) : (
							item.summary
						)}
					</h5>
					<p>{reason}</p>
					{draft && <Reply draft={draft} />}
				</article>
			))}
			{rest.length > 0 && (
				<details open={!actions.length}>
					<summary>
						{rest.length} {actions.length ? "other " : ""}source item
						{rest.length === 1 ? "" : "s"}
					</summary>
					<ul>
						{rest.map(({ item }, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a read returns a fixed list without provider item IDs.
							<li key={i}>
								{item.source}
								{item.sample ? " · sample" : ""} ·{" "}
								{item.url ? (
									<a href={item.url} target="_blank" rel="noreferrer">
										{item.summary}
									</a>
								) : (
									item.summary
								)}
							</li>
						))}
					</ul>
				</details>
			)}
			{actions.some((item) => item.draft) && (
				<small>
					Copy your edits before refreshing or leaving. Send from the source
					app.
				</small>
			)}
		</section>
	);
}
