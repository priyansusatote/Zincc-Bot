import { Component, type ReactNode } from "react";

export class ToolBoundary extends Component<
	{ children: ReactNode },
	{ failed: boolean }
> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		if (!this.state.failed) return this.props.children;
		return (
			<div className="panel" role="alert">
				<div>
					<h3>Couldn't open this tool</h3>
					<p>Reload the workbench to get the current version.</p>
					<button type="button" onClick={() => window.location.reload()}>
						Reload workbench
					</button>
				</div>
			</div>
		);
	}
}
