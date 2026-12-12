export function AgentFace({ agent }: { agent: { id: string } }) {
	const tone =
		[...agent.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5;
	return <span aria-hidden="true" className="agent-face" data-tone={tone} />;
}
