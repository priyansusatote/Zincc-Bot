import { useRef, useState } from "react";
import { BookOpen, X } from "lucide-react";

type Question = { id: string; question: string };
export function ThreadIndex({
	turns,
	jump,
}: {
	turns: Question[];
	jump: (index: number) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	return (
		<>
			<button
				className="question-index"
				type="button"
				onClick={() => {
					setOpen(true);
					dialog.current?.showModal();
				}}
				aria-haspopup="dialog"
			>
				<BookOpen size={14} aria-hidden="true" /> {turns.length} questions
			</button>
			<dialog
				className="workspace-search question-picker"
				aria-label="Jump to a question"
				ref={dialog}
				onClose={() => setOpen(false)}
			>
				<form method="dialog">
					<strong>Jump to a question</strong>
					<button aria-label="Close questions" type="submit">
						<X size={16} />
					</button>
				</form>
				<div className="search-results">
					{open &&
						turns.map((turn, index) => (
							<button
								key={turn.id}
								type="button"
								onClick={() => {
									dialog.current?.close();
									jump(index);
								}}
							>
								<small>{String(index + 1).padStart(2, "0")}</small>
								<span>{turn.question.slice(0, 160)}</span>
							</button>
						))}
				</div>
			</dialog>
		</>
	);
}
