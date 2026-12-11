import type { components } from "./generated/api";
export const names: Record<string, string> = {
	gmail: "Gmail",
	slack: "Slack",
	calendar: "Google Calendar",
};
export function FeedResult({
	result,
}: {
	result: components["schemas"]["ChatRead"];
}) {
	return (
		<section aria-label="App result" className="app-result">
			<strong>
				{names[result.provider] ?? result.provider} · {result.label}
				{result.fixture ? " · sample" : ""}
			</strong>
			{result.action === "unsupported" ? (
				<p>
					This tool can list recent synced items. It cannot perform the
					requested operation.
				</p>
			) : (
				<>
					<small>
						Read recent items · last sync{" "}
						{new Date(result.syncedAt ?? "").toLocaleString()}
					</small>
					{result.items.length ? (
						<ol>
							{result.items.map((item, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a read returns a fixed snapshot without provider item IDs.
								<li key={`${item.stamp}-${i}`}>{item.summary}</li>
							))}
						</ol>
					) : (
						<p>No recent items in the synced account.</p>
					)}
				</>
			)}
		</section>
	);
}
