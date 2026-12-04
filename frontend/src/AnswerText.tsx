import { memo, type ReactNode } from "react";

// Model text stays in React text nodes, including HTML inside code examples.
export const AnswerText = memo(function AnswerText({ text }: { text: string }) {
	const blocks: ReactNode[] = [];
	let lines: string[] = [];
	let fence = "";
	let language = "";
	let start = 0;
	function flush() {
		const body = lines.join("\n");
		if (fence) {
			blocks.push(
				<figure className="answer-code" key={start}>
					<figcaption>{language || "Code"}</figcaption>
					<pre>
						<code>{body}</code>
					</pre>
				</figure>,
			);
		} else if (body.trim()) {
			blocks.push(<p key={start}>{body}</p>);
		}
		lines = [];
	}
	for (const [index, line] of text.split(/\r\n|\r|\n/).entries()) {
		const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (!fence && match && !(match[1][0] === "`" && match[2].includes("`"))) {
			flush();
			start = index;
			fence = match[1];
			language = match[2].trim().split(/\s+/, 1)[0];
		} else if (
			fence &&
			match &&
			match[1].startsWith(fence) &&
			!match[2].trim()
		) {
			flush();
			fence = "";
			start = index + 1;
		} else {
			lines.push(line);
		}
	}
	flush();
	return <>{blocks}</>;
});
