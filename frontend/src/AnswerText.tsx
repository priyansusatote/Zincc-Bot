import "./answer.css";
import { Fragment, memo, useState, type ReactNode } from "react";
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
			{result?.text === text
				? result.ok
					? "Copied"
					: `Select ${kind} to copy`
				: `Copy ${kind}`}
		</button>
	);
}

function CodeBlock({ text, language }: { text: string; language?: string }) {
	return (
		<figure className="answer-code">
			<figcaption>
				<span>{language?.split(/\s+/)[0] || "Code"}</span>
				<CopyText text={text} kind="code" />
			</figcaption>
			<pre>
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

export const AnswerText = memo(function AnswerText({
	text,
	complete,
	actions,
	progress,
}: {
	actions?: ReactNode;
	progress?: string;
	text: string;
	complete: boolean;
}) {
	let body: ReactNode;
	try {
		body = renderTokens(lexer(text));
	} catch {
		body = <p className="answer-plain">{text}</p>;
	}
	return (
		<>
			{progress && (
				<details className="work-log">
					<summary>
						{complete ? "View activity" : progress.split("\n").at(-1)}
					</summary>
					<ol>
						{progress.split("\n").map((label) => (
							<li key={label}>{label}</li>
						))}
					</ol>
				</details>
			)}
			{text && <div className="answer-prose">{body}</div>}
			{complete && (
				<footer className="answer-tools">
					<CopyText text={text} kind="reply" />
					{actions}
				</footer>
			)}
		</>
	);
});
