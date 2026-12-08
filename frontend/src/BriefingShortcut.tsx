import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarClock } from "lucide-react";
import { client } from "./client";
import { briefingTime } from "./briefing-time";
import type { components } from "./generated/api";

export function BriefingShortcut({
	workspace,
	open,
}: {
	workspace: string;
	open: (scheduled?: boolean) => void;
}) {
	const [next, setNext] = useState<components["schemas"]["BriefingSchedule"]>();
	useEffect(() => {
		const ctl = new AbortController();
		void client
			.GET("/api/workspaces/{workspaceId}/integrations/briefing-schedules", {
				params: { path: { workspaceId: workspace } },
				signal: ctl.signal,
			})
			.then((r) => {
				if (!ctl.signal.aborted && Array.isArray(r.data?.schedules))
					setNext(r.data.schedules.find((s) => !s.paused && !s.sample));
			})
			.catch(() => {
				/* The on-demand reader can still open when scheduling is unavailable. */
			});
		return () => ctl.abort();
	}, [workspace]);
	return (
		<button
			className="briefing-shortcut"
			type="button"
			onClick={() => open(!!next)}
		>
			<CalendarClock />
			<span>
				<strong>{next?.name ?? "Brief my workspace"}</strong>
				<small>
					{next?.nextTime
						? "Next " + briefingTime(next.nextTime, next.zone)
						: "Read today’s updates · Make it daily"}
				</small>
			</span>
			<ArrowUpRight />
		</button>
	);
}
