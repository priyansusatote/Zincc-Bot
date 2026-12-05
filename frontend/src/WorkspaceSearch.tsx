import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";

type Item = { id: string; label: string; group: string; open: () => void };

export function WorkspaceSearch({ items }: { items: Item[] }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const field = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState("");
	const [shown, setShown] = useState(false);
	const open = useCallback(() => {
		if (dialog.current?.open) return;
		setQuery("");
		setShown(true);
		dialog.current?.showModal();
		field.current?.focus();
	}, []);
	useEffect(() => {
		function shortcut(e: KeyboardEvent) {
			if (
				(e.ctrlKey || e.metaKey) &&
				!e.altKey &&
				e.key.toLowerCase() === "k"
			) {
				e.preventDefault();
				open();
			}
		}
		document.addEventListener("keydown", shortcut);
		return () => document.removeEventListener("keydown", shortcut);
	}, [open]);
	const terms = query.toLocaleLowerCase().trim().split(/\s+/);
	const matches = items.filter((item) =>
		terms.every((t) =>
			(item.label + " " + item.group).toLocaleLowerCase().includes(t),
		),
	);
	function choose(item: Item) {
		dialog.current?.close();
		item.open();
	}
	return (
		<>
			<button type="button" className="search-workspace" onClick={open}>
				<Search size={16} />
				Find in workspace <kbd>Ctrl K</kbd>
			</button>
			<dialog
				ref={dialog}
				className="workspace-search"
				aria-label="Find in workspace"
				onClose={(e) => {
					if (!e.currentTarget.open) setShown(false);
				}}
				onKeyDown={(e) => {
					if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
					const buttons = Array.from(
						e.currentTarget.querySelectorAll<HTMLButtonElement>(
							".search-results button",
						),
					);
					if (!buttons.length) return;
					const index = buttons.indexOf(
						document.activeElement as HTMLButtonElement,
					);
					if (index < 0 && document.activeElement !== field.current) return;
					e.preventDefault();
					if (e.key === "ArrowDown")
						buttons[(index + 1) % buttons.length].focus();
					else if (index === 0) field.current?.focus();
					else buttons[index < 0 ? buttons.length - 1 : index - 1].focus();
				}}
			>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (matches[0]) choose(matches[0]);
					}}
				>
					<Search size={19} />
					<input
						ref={field}
						aria-label="Search tools and conversations"
						placeholder="Search tools and conversations…"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
					<button
						type="button"
						aria-label="Close search"
						onClick={() => dialog.current?.close()}
					>
						<X size={16} />
					</button>
				</form>
				<div className="search-results">
					{shown &&
						matches.map((item) => (
							<button type="button" key={item.id} onClick={() => choose(item)}>
								<span>{item.label}</span>
								<small>{item.group}</small>
								<ArrowUpRight size={14} />
							</button>
						))}
					{!matches.length && (
						<p role="status">No matching tools or conversations.</p>
					)}
				</div>
			</dialog>
		</>
	);
}
