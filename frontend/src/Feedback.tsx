import { useEffect, useRef, useState } from "react";
import { AudioLines, Orbit, VolumeX } from "lucide-react";

const key = "zincc.motion";
function motionOn() {
	try {
		return localStorage.getItem(key) !== "off";
	} catch {
		return true;
	}
}

function cue(audio: AudioContext, notes: number[]) {
	if (audio.state === "closed") return;
	if (audio.state === "suspended") void audio.resume().catch(() => {});
	const start = audio.currentTime;
	notes.forEach((pitch, i) => {
		const t = start + i * 0.042;
		const tone = audio.createOscillator(),
			level = audio.createGain();
		tone.frequency.value = pitch;
		level.gain.setValueAtTime(0, t);
		level.gain.linearRampToValueAtTime(0.038, t + 0.007);
		level.gain.exponentialRampToValueAtTime(0.0001, t + 0.135);
		tone.connect(level).connect(audio.destination);
		tone.start(t);
		tone.stop(t + 0.14);
	});
}

export function Feedback() {
	const audio = useRef<AudioContext | null>(null);
	const [sound, setSound] = useState(false);
	const [available, setAvailable] = useState(() => !!window.AudioContext);
	const [animate, setAnimate] = useState(motionOn);
	const [reduced, setReduced] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);

	useEffect(() => {
		const query = matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => setReduced(query.matches);
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	useEffect(() => {
		document.documentElement.dataset.motion =
			animate && !reduced ? "on" : "off";
	}, [animate, reduced]);
	useEffect(() => {
		function click(event: MouseEvent) {
			if (
				!event.isTrusted ||
				!audio.current ||
				!(event.target instanceof Element)
			)
				return;
			const item = event.target.closest("button:enabled,summary");
			if (!item || item.closest(".feedback")) return;
			cue(
				audio.current,
				item.matches(".send,button[type=submit]")
					? [494, 740]
					: item.closest("nav,.shortcuts")
						? [392, 494]
						: [587],
			);
		}
		document.addEventListener("click", click, true);
		return () => {
			document.removeEventListener("click", click, true);
			void audio.current?.close();
		};
	}, []);
	function toggleSound() {
		if (audio.current) {
			void audio.current.close();
			audio.current = null;
			setSound(false);
		} else {
			try {
				audio.current = new AudioContext();
				cue(audio.current, [392, 494, 587]);
				setSound(true);
			} catch {
				setAvailable(false);
			}
		}
	}
	return (
		<div className="feedback">
			<button
				type="button"
				aria-pressed={animate && !reduced}
				aria-label="Interface motion"
				disabled={reduced}
				title={
					reduced
						? "Reduced motion from system settings"
						: animate
							? "Pause motion"
							: "Enable motion"
				}
				onClick={() => {
					setAnimate(!animate);
					try {
						localStorage.setItem(key, animate ? "off" : "on");
					} catch {
						/* Session only */
					}
				}}
			>
				<Orbit size={17} />
			</button>
			<button
				type="button"
				aria-label="Interface sounds"
				aria-pressed={sound}
				disabled={!available}
				title={
					!available
						? "Sound unavailable"
						: sound
							? "Mute interface sounds"
							: "Enable interface sounds for this session"
				}
				onClick={toggleSound}
			>
				{sound ? <AudioLines size={17} /> : <VolumeX size={17} />}
			</button>
		</div>
	);
}
