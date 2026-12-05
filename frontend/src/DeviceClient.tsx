import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import type { Session } from "./client";

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined;
export function registerClient() {
	if (!registration && window.isSecureContext && "serviceWorker" in navigator)
		registration = navigator.serviceWorker
			.register("/workbench/device-worker.js", {
				scope: "/workbench/",
				updateViaCache: "none",
			})
			.catch(() => undefined);
	return registration;
}

const notifications = new WeakSet<Session>();
export function notifyTurn(session: Session, review = false) {
	if (
		!notifications.has(session) ||
		!document.hidden ||
		!("Notification" in window) ||
		Notification.permission !== "granted"
	)
		return;
	void registerClient()
		?.then((worker) => {
			if (worker?.active && notifications.has(session) && document.hidden)
				return worker.showNotification("Zincc", {
					body: review
						? "A run needs your review."
						: "Your conversation has an update.",
					tag: "zincc-turn",
				});
		})
		.catch(() => {});
}
export function ClientSettings({ session }: { session: Session }) {
	const [status, setStatus] = useState("");
	const [enabled, setEnabled] = useState(notifications.has(session));
	async function toggle() {
		if (enabled) {
			notifications.delete(session);
			setEnabled(false);
			return;
		}
		try {
			const permission = await Notification.requestPermission();
			const worker = await registerClient();
			if (permission !== "granted" || !worker?.active) {
				setStatus(
					"Notifications unavailable. Check device permissions and reopen the workbench.",
				);
				return;
			}
			notifications.add(session);
			setEnabled(true);
			setStatus("");
		} catch {
			setStatus("This device could not enable notifications.");
		}
	}
	return (
		<section aria-label="Device settings">
			<h3>On this device</h3>
			<p>
				Install Zincc from your browser menu. On iPhone, use Safari’s Share menu
				and Add to Home Screen.
			</p>
			{"Notification" in window && (
				<button
					type="button"
					className="secondary"
					aria-pressed={enabled}
					onClick={() => void toggle()}
				>
					{enabled ? "Mute" : "Enable"} background-tab updates
				</button>
			)}
			{status && <p role="status">{status}</p>}
		</section>
	);
}

type Runtime = {
	sendMessage: (
		id: string,
		msg: object,
	) => Promise<{ source: string; text: string } | null>;
};
export function SelectionImport({
	account,
	workspace,
	onImport,
}: {
	account: string;
	workspace: string;
	onImport: (text: string) => void;
}) {
	const [ticket, setTicket] = useState(
		() => /^#selection=([a-f0-9-]{36})$/.exec(location.hash)?.[1],
	);
	const [status, setStatus] = useState("");
	const alive = useRef(false);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);
	if (!ticket) return null;
	function clear() {
		history.replaceState(
			history.state,
			"",
			location.pathname + location.search,
		);
		setTicket(undefined);
	}
	async function collect() {
		try {
			const runtime = (window as Window & { chrome?: { runtime?: Runtime } })
				.chrome?.runtime;
			const item = await runtime?.sendMessage(
				"hofkmboleelalimapolmpppkjlifdgjd",
				{ action: "collect", ticket },
			);
			if (!alive.current) return;
			if (
				!item ||
				typeof item.source !== "string" ||
				typeof item.text !== "string" ||
				!item.text ||
				item.text.length > 4000
			)
				throw Error();
			onImport("Selected text from " + item.source + "\n\n" + item.text);
			clear();
		} catch {
			if (alive.current)
				setStatus(
					"Selection expired or unavailable. Share it again from the source tab.",
				);
		}
	}
	return (
		<section aria-label="Shared selection">
			<p>
				Import selected page text into a draft for {account} in {workspace}?
			</p>
			<button type="button" onClick={() => void collect()}>
				Import selection
			</button>{" "}
			<button type="button" onClick={clear}>
				Dismiss
			</button>
			{status && <p role="status">{status}</p>}
		</section>
	);
}

type Recognition = {
	processLocally: boolean;
	lang: string;
	start: () => void;
	abort: () => void;
	onresult:
		| ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
		| null;
	onend: (() => void) | null;
	onerror: (() => void) | null;
};
type Recognizer = {
	new (): Recognition;
	available?: (o: {
		langs: string[];
		processLocally: boolean;
	}) => Promise<string>;
};
function localRecognizer() {
	const w = window as Window & {
		SpeechRecognition?: Recognizer;
		webkitSpeechRecognition?: Recognizer;
	};
	return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
export function Dictation({
	append,
	disabled,
}: {
	append: (s: string) => void;
	disabled: boolean;
}) {
	const [state, setState] = useState<"idle" | "starting" | "listening">("idle");
	const [message, setMessage] = useState("");
	const ref = useRef<Recognition | null>(null);
	const epoch = useRef(0);
	useEffect(() => {
		const stop = () => {
			epoch.current++;
			ref.current?.abort();
			ref.current = null;
		};
		const hidden = () => {
			if (document.hidden) {
				stop();
				setState("idle");
			}
		};
		document.addEventListener("visibilitychange", hidden);
		return () => {
			document.removeEventListener("visibilitychange", hidden);
			stop();
		};
	}, []);
	const ctor = localRecognizer();
	if (!ctor?.available) return null;
	async function toggle() {
		if (ref.current) {
			ref.current.abort();
			return;
		}
		const id = ++epoch.current;
		setState("starting");
		setMessage("");
		try {
			const lang = navigator.language;
			if (
				!ctor?.available ||
				(await ctor.available({ langs: [lang], processLocally: true })) !==
					"available"
			)
				throw Error();
			if (id !== epoch.current) return;
			const r = new ctor();
			if (!("processLocally" in r)) throw Error();
			r.lang = lang;
			r.processLocally = true;
			ref.current = r;
			r.onresult = (e) => {
				if (id === epoch.current) append(e.results[0]?.[0]?.transcript ?? "");
			};
			r.onerror = () => {
				if (id === epoch.current)
					setMessage(
						"Dictation ended. Check your microphone and device settings.",
					);
			};
			r.onend = () => {
				if (id === epoch.current) {
					ref.current = null;
					setState("idle");
				}
			};
			r.start();
			setState("listening");
		} catch {
			if (id === epoch.current) {
				ref.current = null;
				setState("idle");
				setMessage("On-device speech is unavailable for this language.");
			}
		}
	}
	return (
		<>
			<button
				type="button"
				className="apps-toggle dictation"
				title={state === "listening" ? "Stop dictation" : "Dictate"}
				disabled={disabled || state === "starting"}
				aria-pressed={state === "listening"}
				onClick={() => void toggle()}
			>
				{state === "listening" ? <Square size={15} /> : <Mic size={15} />}
				<span className="sr-only">
					{state === "listening" ? "Stop dictation" : "Dictate"}
				</span>
			</button>
			{message && <span role="status">{message}</span>}
		</>
	);
}

export function ReadAloud({ text }: { text: string }) {
	const [voice, setVoice] = useState<SpeechSynthesisVoice>();
	const [speaking, setSpeaking] = useState(false);
	useEffect(() => {
		const synth = window.speechSynthesis;
		if (!synth) return;
		const voices = () => {
			const local = synth.getVoices().filter((v) => v.localService);
			setVoice(
				local.find((v) => v.lang === navigator.language) ??
					local.find(
						(v) => v.lang.split("-")[0] === navigator.language.split("-")[0],
					),
			);
		};
		const hide = () => {
			if (document.hidden) {
				synth.cancel();
				setSpeaking(false);
			}
		};
		voices();
		synth.addEventListener("voiceschanged", voices);
		document.addEventListener("visibilitychange", hide);
		return () => {
			synth.removeEventListener("voiceschanged", voices);
			document.removeEventListener("visibilitychange", hide);
			synth.cancel();
		};
	}, []);
	if (!voice) return null;
	function speak() {
		const synth = window.speechSynthesis;
		synth.cancel();
		if (speaking) {
			setSpeaking(false);
			return;
		}
		const utterance = new SpeechSynthesisUtterance(text);
		utterance.voice = voice ?? null;
		utterance.onend = utterance.onerror = () => setSpeaking(false);
		setSpeaking(true);
		synth.speak(utterance);
	}
	return (
		<button
			className="secondary"
			type="button"
			aria-pressed={speaking}
			onClick={speak}
		>
			{speaking ? "Stop reading" : "Read last reply aloud"}
		</button>
	);
}
