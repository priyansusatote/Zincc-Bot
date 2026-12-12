import { Activity } from "lucide-react";

export function ToolActivity({
	calls,
	progress,
	uncertain,
}: {
	calls: string[];
	progress?: string;
	uncertain?: boolean;
}) {
	return (
		<details
			className="call-trace"
			data-live={!!progress}
			data-uncertain={uncertain}
		>
			<summary>
				<Activity size={16} aria-hidden="true" /> <strong>Tool activity</strong>
				<span role="status">
					{progress || (uncertain ? "Unconfirmed" : "Response received")}
				</span>
			</summary>
			<ol aria-label="Requested operations">
				{calls.map((call) => (
					<li key={call}>{call}</li>
				))}
			</ol>
		</details>
	);
}
