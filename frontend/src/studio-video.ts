import { dimensions, paint, type Source } from "./studio-render";

// Encode fixed timestamps. Waiting for the encoder changes export latency, never the scene clock.
export async function recordScene(
	source: Source,
	tone: boolean,
	signal: AbortSignal,
	progress: (n: number) => void,
): Promise<Blob> {
	const {
		Output,
		WebMOutputFormat,
		BufferTarget,
		CanvasSource,
		AudioBufferSource,
		Quality,
		canEncodeVideo,
		canEncodeAudio,
	} = await import("mediabunny");
	const canvas = document.createElement("canvas");
	[canvas.width, canvas.height] = dimensions.Scene;
	if (
		!(await canEncodeVideo("vp8", {
			width: canvas.width,
			height: canvas.height,
		})) ||
		(tone &&
			!(await canEncodeAudio("opus", {
				sampleRate: 48000,
				numberOfChannels: 1,
			})))
	)
		throw Error("This browser cannot encode the selected VP8/Opus profile.");
	const output = new Output({
		target: new BufferTarget(),
		format: new WebMOutputFormat(),
	});
	const video = new CanvasSource(canvas, {
		codec: "vp8",
		quality: new Quality({ bitrate: 2400000 }),
	});
	const fps = 15,
		frames = source.seconds * fps;
	output.addVideoTrack(video, { frameRate: fps });
	const audio = tone
		? new AudioBufferSource({
				codec: "opus",
				quality: new Quality({ bitrate: 64000 }),
			})
		: undefined;
	if (audio) output.addAudioTrack(audio);
	signal.throwIfAborted();
	await output.start();
	try {
		const mix = async () => {
			if (!audio) return;
			const rate = 48000,
				buffer = new AudioBuffer({
					numberOfChannels: 1,
					sampleRate: rate,
					length: source.seconds * rate,
				});
			const channel = buffer.getChannelData(0);
			for (let i = 0; i < channel.length; i++) {
				const t = i / rate,
					envelope = Math.min(1, t * 8, (source.seconds - t) * 8);
				channel[i] =
					envelope *
					(0.034 * Math.sin(t * 2 * Math.PI * 196) +
						0.015 * Math.sin(t * 2 * Math.PI * 294));
			}
			await audio.add(buffer);
			audio.close();
		};
		const picture = async () => {
			for (let f = 0; f < frames; f++) {
				signal.throwIfAborted();
				await paint(canvas, source, "Scene", f / (frames - 1));
				await video.add(f / fps, 1 / fps);
				progress((f + 1) / frames);
			}
			video.close();
		};
		await Promise.all([mix(), picture()]);
		signal.throwIfAborted();
		await output.finalize();
		if (!output.target.buffer?.byteLength)
			throw Error("Encoder returned an empty movie.");
		return new Blob([output.target.buffer], { type: "video/webm" });
	} catch (error) {
		await output.cancel().catch(() => {});
		throw error;
	}
}

export function captions(source: Source): Blob {
	const caption = (source.copy.trim() || source.title)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replace(/\s+/gu, " ");
	return new Blob(
		[
			`WEBVTT\n\n00:00:00.000 --> 00:00:${String(source.seconds).padStart(2, "0")}.000\n${caption}\n`,
		],
		{ type: "text/vtt;charset=utf-8" },
	);
}
