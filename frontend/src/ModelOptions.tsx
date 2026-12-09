export function modelLabel(id: string) {
	return id === "openrouter-free" ? "OpenRouter · Auto (free)" : id;
}

export function ModelOptions({ routes }: { routes: string[] }) {
	return routes.map((id) => (
		<option key={id} value={id}>
			{modelLabel(id)}
		</option>
	));
}
