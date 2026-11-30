import { useEffect, useRef, useState } from "react";
import type { Session } from "./client";
export function StudioImages({
	base,
	session,
}: {
	base: string;
	session: Session;
}) {
	const [cap, setCap] = useState<{ enabled: boolean; model: string }>(),
		[prompt, setPrompt] = useState(""),
		[file, setFile] = useState<File>(),
		[image, setImage] = useState(""),
		[info, setInfo] = useState(""),
		[busy, setBusy] = useState(false);
	const job = useRef<{ id: string; controller: AbortController } | null>(null);
	useEffect(() => {
		const c = new AbortController();
		fetch(base + "/images", { signal: c.signal, cache: "no-store" })
			.then((r) => {
				if (!r.ok) throw Error();
				return r.json();
			})
			.then(setCap)
			.catch(() => {
				if (!c.signal.aborted) setInfo("Image service status unavailable.");
			});
		return () => {
			c.abort();
			job.current?.controller.abort();
		};
	}, [base]);
	const headers = {
		"Content-Type": "application/json",
		[session.csrfHeader]: session.csrfToken,
	};
	async function run() {
		if (job.current || !prompt.trim()) return;
		const id = crypto.randomUUID(),
			controller = new AbortController();
		job.current = { id, controller };
		setBusy(true);
		setInfo("");
		setImage("");
		try {
			let png: string | undefined;
			if (file) {
				if (file.size > 4_000_000)
					throw Error("Choose a PNG smaller than 4 MB.");
				png = await new Promise<string>((resolve, reject) => {
					const r = new FileReader();
					r.onload = () => resolve(String(r.result).split(",")[1]);
					r.onerror = () => reject(Error("Could not read the image."));
					r.readAsDataURL(file);
				});
			}
			const res = await fetch(base + "/images/" + id, {
				method: "POST",
				signal: controller.signal,
				headers,
				body: JSON.stringify({ prompt, png }),
			});
			if (!res.ok)
				throw Error(
					res.status === 429
						? "Image service busy."
						: "Image model did not return a usable PNG.",
				);
			const data = await res.json();
			const url = "data:image/png;base64," + data.png;
			const preview = new Image();
			preview.src = url;
			await preview.decode();
			controller.signal.throwIfAborted();
			setImage(url);
			setInfo(`${data.model} · ${data.cost}. ${data.rights}`);
		} catch (e) {
			setInfo(
				controller.signal.aborted
					? "Image request cancelled."
					: e instanceof Error
						? e.message
						: "Image request failed.",
			);
		} finally {
			setBusy(false);
			job.current = null;
		}
	}
	return (
		<details>
			<summary>Image model</summary>
			{!cap?.enabled ? (
				<p>
					{info ||
						"A local image generation and editing endpoint has not been configured."}
				</p>
			) : (
				<>
					<label>
						Image instructions
						<textarea
							disabled={busy}
							maxLength={3000}
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
						/>
					</label>
					<label>
						Source PNG for editing (optional)
						<input
							type="file"
							accept="image/png"
							disabled={busy}
							onChange={(e) => setFile(e.target.files?.[0])}
						/>
					</label>
					<button
						type="button"
						disabled={!prompt.trim() || busy}
						onClick={() => void run()}
					>
						{file ? "Edit image" : "Generate image"} with {cap.model}
					</button>
					{busy && (
						<button
							type="button"
							onClick={async () => {
								const current = job.current;
								if (current) {
									try {
										await fetch(base + "/images/" + current.id, {
											method: "DELETE",
											headers,
										});
									} finally {
										current.controller.abort();
									}
								}
							}}
						>
							Cancel image request
						</button>
					)}
					{image && (
						<>
							<img
								className="studio-preview"
								src={image}
								alt="Generated artwork"
							/>
							<a href={image} download="zincc-artwork.png">
								Download PNG
							</a>
						</>
					)}
					{info && <p role="status">{info}</p>}
				</>
			)}
		</details>
	);
}
