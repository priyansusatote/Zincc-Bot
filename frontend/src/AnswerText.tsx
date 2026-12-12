import "./answer.css";
import { BookOpen, Copy, X } from "lucide-react";
import {
	Fragment,
	memo,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { lexer, type MarkedToken, type Token, type Tokens } from "marked";

function CopyText({ text, kind }: { text: string; kind: "code" | "reply" }) {
	const [result, setResult] = useState<{ text: string; ok: boolean }>();
	return (
		<button
			className="answer-copy"
			type="button"
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(text);
					setResult({ text, ok: true });
				} catch {
					setResult({ text, ok: false });
				}
			}}
			aria-live="polite"
		>
			<Copy size={13} aria-hidden="true" />
			{result?.text === text
				? result.ok
					? "Copied"
					: `Select ${kind} to copy`
				: `Copy ${kind}`}
		</button>
	);
}

function CodeBlock({ text, language }: { text: string; language?: string }) {
	const [wrap, setWrap] = useState(false);
	return (
		<figure className="answer-code">
			<figcaption>
				<span>{language?.split(/\s+/)[0] || "Code"}</span>
				<button
					type="button"
					aria-pressed={wrap}
					onClick={() => setWrap(!wrap)}
				>
					Wrap
				</button>
				<CopyText text={text} kind="code" />
			</figcaption>
			<pre data-wrap={wrap}>
				<code>{text}</code>
			</pre>
		</figure>
	);
}

// Offsets are stable while new tokens are appended during streaming.
function renderTokens(tokens: Token[]): ReactNode {
	let offset = 0;
	return tokens.map((token) => {
		const key = offset;
		offset += token.raw.length;
		return <Fragment key={key}>{renderToken(token as MarkedToken)}</Fragment>;
	});
}

function cells(row: Tokens.TableCell[], header: boolean) {
	const Cell = header ? "th" : "td";
	return row.map((cell, column) => (
		<Cell
			// biome-ignore lint/suspicious/noArrayIndexKey: table cells are positional.
			key={column}
			scope={header ? "col" : undefined}
			style={{ textAlign: cell.align ?? undefined }}
		>
			{renderTokens(cell.tokens)}
		</Cell>
	));
}

function renderToken(token: MarkedToken): ReactNode {
	switch (token.type) {
		case "space":
		case "def":
			return null;
		case "text":
			return token.tokens ? renderTokens(token.tokens) : token.text;
		case "escape":
		case "html":
			return token.text;
		case "image":
			return token.text;
		case "hr":
			return <hr />;
		case "br":
			return <br />;
		case "checkbox":
			return token.checked ? "☑ " : "☐ ";
		case "codespan":
			return <code>{token.text}</code>;
		case "code":
			return <CodeBlock text={token.text} language={token.lang} />;
		case "paragraph":
			return <p>{renderTokens(token.tokens)}</p>;
		case "strong":
			return <strong>{renderTokens(token.tokens)}</strong>;
		case "em":
			return <em>{renderTokens(token.tokens)}</em>;
		case "del":
			return <del>{renderTokens(token.tokens)}</del>;
		case "blockquote":
			return <blockquote>{renderTokens(token.tokens)}</blockquote>;
		case "heading": {
			const Heading =
				token.depth === 1 ? "h4" : token.depth === 2 ? "h5" : "h6";
			return <Heading>{renderTokens(token.tokens)}</Heading>;
		}
		case "link": {
			const content = renderTokens(token.tokens);
			const url = URL.parse(token.href);
			return url &&
				["https:", "http:"].includes(url.protocol) &&
				!url.username &&
				!url.password ? (
				<a href={url.href} target="_blank" rel="noopener noreferrer">
					{content}
				</a>
			) : (
				content
			);
		}
		case "list":
			return token.ordered ? (
				<ol start={token.start || 1}>{renderTokens(token.items)}</ol>
			) : (
				<ul>{renderTokens(token.items)}</ul>
			);
		case "list_item":
			return <li>{renderTokens(token.tokens)}</li>;
		case "table":
			return (
				<div className="answer-table">
					<table>
						<thead>
							<tr>{cells(token.header, true)}</tr>
						</thead>
						<tbody>
							{token.rows.map((row, index) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: streamed rows do not reorder.
								<tr key={index}>{cells(row, false)}</tr>
							))}
						</tbody>
					</table>
				</div>
			);
	}
}

// Smooth only small, plain, append-only bursts. Snapshots, corrections, code,
// and terminal events always become visible in full.
function usePresentedText(text: string, streaming: boolean) {
	const [visible, show] = useState(text);
	const shown = useRef(text);
	useLayoutEffect(() => {
		const start = shown.current;
		const tail = text.slice(start.length);
		const paint = (value: string) => {
			shown.current = value;
			show(value);
		};
		if (
			!streaming ||
			document.hidden ||
			document.documentElement.dataset.motion !== "on" ||
			!text.startsWith(start) ||
			text.length > 12000 ||
			tail.length > 480 ||
			/[\n\r|*_~\x60<>[\]()]/.test(tail) ||
			text.includes("\x60\x60\x60")
		) {
			paint(text);
			return;
		}
		const words = tail.split(/(?<=\s)/u);
		if (words.length < 3) {
			paint(text);
			return;
		}
		const frames = Math.min(5, words.length);
		let i = 1;
		const reveal = () => {
			const count = Math.ceil((i++ / frames) * words.length);
			paint(start + words.slice(0, count).join(""));
		};
		reveal();
		const timer = window.setInterval(() => {
			if (
				document.hidden ||
				document.documentElement.dataset.motion !== "on" ||
				i >= frames
			) {
				clearInterval(timer);
				paint(text);
			} else reveal();
		}, 32);
		return () => clearInterval(timer);
	}, [text, streaming]);
	return streaming && text.startsWith(visible) ? visible : text;
}

const Prose = memo(function Prose({ text }: { text: string }) {
	let body: ReactNode;
	try {
		body = renderTokens(lexer(text));
	} catch {
		body = <p className="answer-plain">{text}</p>;
	}
	return <div className="answer-prose">{body}</div>;
});

function Reader({ text }: { text: string }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	const [large, setLarge] = useState(false);
	return (
		<>
			<button
				type="button"
				aria-haspopup="dialog"
				onClick={() => {
					setOpen(true);
					dialog.current?.showModal();
				}}
			>
				<BookOpen size={14} aria-hidden="true" /> Focus
			</button>
			<dialog
				className="answer-reader"
				ref={dialog}
				aria-label="Read reply"
				onClose={() => setOpen(false)}
			>
				<header>
					<strong>Reply</strong>
					<button
						type="button"
						aria-pressed={large}
						onClick={() => setLarge(!large)}
					>
						Larger text
					</button>
					<CopyText text={text} kind="reply" />
					<button
						type="button"
						aria-label="Close reader"
						onClick={() => dialog.current?.close()}
					>
						<X size={17} aria-hidden="true" />
					</button>
				</header>
				{open && (
					// biome-ignore lint/a11y/noNoninteractiveTabindex: independently scrolling region must accept PageDown even with no links.
					<section aria-label="Reply text" tabIndex={0} data-large={large}>
						<Prose text={text} />
					</section>
				)}
			</dialog>
		</>
	);
}

export const AnswerText = memo(function AnswerText({
	text,
	complete,
	actions,
	progress,
	streaming = false,
}: {
	actions?: ReactNode;
	progress?: string;
	text: string;
	complete: boolean;
	streaming?: boolean;
}) {
	const visible = usePresentedText(text, streaming);
	const steps = progress?.split("\n").filter(Boolean);
	return (
		<>
			{!!steps?.length && (
				<details className="work-log" data-live={streaming}>
					<summary>{streaming ? steps.at(-1) : "View activity"}</summary>
					<ol>
						{steps.map((label, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: activity records are append-only and labels can repeat.
							<li key={i}>{label}</li>
						))}
					</ol>
				</details>
			)}
			{visible && <Prose text={visible} />}
			{complete && (
				<footer className="answer-tools">
					<CopyText text={text} kind="reply" />
					{text.length >= 220 && <Reader text={text} />}
					{actions}
				</footer>
			)}
		</>
	);
});
