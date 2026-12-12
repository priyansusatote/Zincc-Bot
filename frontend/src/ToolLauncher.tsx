import { Layers } from "lucide-react";
import { createPortal } from "react-dom";
import { lazy, Suspense, useState } from "react";
import type { Session } from "./client";
const Desk = lazy(() => import("./ToolDesk"));
export function ToolLauncher(props: {
	session: Session;
	workspace: string;
	route?: string;
	initial?: string;
	research?: boolean;
	match?: boolean;
	plan?: boolean;
	onClose?: () => void;
}) {
	const [open, set] = useState(false);
	return (
		<>
			<button
				type="button"
				className="launch-tools"
				aria-haspopup="dialog"
				onClick={() => set(true)}
			>
				<Layers size={15} aria-hidden="true" />
				{props.research
					? "Web, papers & news · Context.dev"
					: props.route
						? "Find a tool"
						: "Explore Composio & MCP"}
			</button>
			{(open || props.match) &&
				createPortal(
					<Suspense fallback={<small>Opening tools…</small>}>
						<Desk
							{...props}
							close={() => {
								set(false);
								props.onClose?.();
							}}
						/>
					</Suspense>,
					document.body,
				)}
		</>
	);
}
