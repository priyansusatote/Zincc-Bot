import { useRef, useState } from "react";

export function PageSections() {
	const menu = useRef<HTMLDetailsElement>(null);
	const [items, setItems] = useState<{ title: string; target: HTMLElement }[]>(
		[],
	);
	return (
		<details
			className="page-sections"
			ref={menu}
			onKeyDown={(e) => {
				if (e.key === "Escape" && menu.current?.open) {
					menu.current.open = false;
					menu.current.querySelector("summary")?.focus();
				}
			}}
			onToggle={(e) => {
				if (!e.currentTarget.open) return;
				const page = e.currentTarget.closest(".tool-view");
				const links = new Map<string, HTMLElement>();
				for (const target of page?.querySelectorAll<HTMLElement>(
					"section[aria-label], h3",
				) ?? []) {
					if (
						!target.getClientRects().length ||
						target.closest(".answer-prose")
					)
						continue;
					const title = (
						target.getAttribute("aria-label") || target.textContent
					)?.trim();
					if (title && !links.has(title)) links.set(title, target);
				}
				setItems(Array.from(links, ([title, target]) => ({ title, target })));
			}}
		>
			<summary>Page sections</summary>
			<nav aria-label="Page sections">
				{items.length === 0 && <p>No sections available yet.</p>}
				{items.map(({ title, target }) => (
					<button
						key={title}
						type="button"
						onClick={() => {
							if (menu.current) menu.current.open = false;
							if (!target.isConnected) return;
							target.tabIndex = -1;
							target.focus({ preventScroll: true });
							target.scrollIntoView({ block: "start" });
						}}
					>
						{title}
					</button>
				))}
			</nav>
		</details>
	);
}
