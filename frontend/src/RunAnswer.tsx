import { AnswerText } from "./AnswerText";
import type { components } from "./generated/api";
type Run = components["schemas"]["AgentRun"];
export function RunAnswer({ run }: { run: Run }) {
	let tasks: string[] | undefined;
	if (run.lastStep === "list" && run.observation) {
		try {
			const value: unknown = JSON.parse(run.observation);
			if (Array.isArray(value) && value.every((v) => typeof v === "string"))
				tasks = value;
		} catch {
			/* Older observations can contain plain text. */
		}
	}
	const listIsAnswer =
		tasks &&
		run.mode === "list" &&
		run.state === "completed" &&
		run.outcome === "Task list: " + run.observation;
	return (
		<>
			{run.lastStep && (
				<details className="step-detail" open={listIsAnswer || undefined}>
					<summary>
						{run.lastStep === "list"
							? "Read task list"
							: "Latest tool step · " + run.lastStep}
					</summary>
					{tasks ? (
						tasks.length ? (
							<ul>
								{tasks.map((title, index) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: equal task titles can occur in one fixed observation.
									<li key={index}>{title}</li>
								))}
							</ul>
						) : (
							<p>No tasks returned.</p>
						)
					) : run.observation ? (
						<pre>{run.observation}</pre>
					) : (
						<p>No observation recorded.</p>
					)}
				</details>
			)}
			{run.outcome && !listIsAnswer && (
				<AnswerText
					text={
						["thread", "compact", "fresh", "model"].includes(run.mode)
							? run.outcome.replace(/^Model response: /, "")
							: run.outcome
					}
					complete={run.state === "completed"}
				/>
			)}
		</>
	);
}
export function needsDecision(run: Run) {
	return run.state === "waiting" || (run.state === "unknown" && !!run.digest);
}
export const stateLabels: Record<string, string> = {
	waiting: "Awaiting review",
	unknown: "Delivery unconfirmed",
	running: "In progress",
	dispatching: "Sending",
	approved: "Approved",
	completed: "Completed",
	cancelled: "Cancelled",
	queued: "Queued",
	failed: "Failed",
};
