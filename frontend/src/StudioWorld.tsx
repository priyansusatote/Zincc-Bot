import { useEffect, useRef, useState } from "react";
import type { Source } from "./studio-render";

// Only this installed shader executes. Projects supply geometry parameters and colors.
const vertex = `#version 300 es
in vec3 corner;
uniform vec3 center;uniform float size,angle;uniform vec2 camera;
out float light;
void main(){
 float c=cos(angle),s=sin(angle);
 vec3 rotated=vec3(c*corner.x-s*corner.z,corner.y,s*corner.x+c*corner.z);
 vec3 p=center+size*rotated-vec3(camera.x,0.,camera.y);
 float z=max(.25,-p.z);
 gl_Position=vec4(p.x*.95,p.y*1.68,z*1.004-.2,z);
 light=.7+.25*corner.y+.12*rotated.x;
}`;
const fragment = `#version 300 es
precision mediump float;
in float light;uniform vec3 color;out vec4 pixel;
void main(){pixel=vec4(color*clamp(light,.4,1.2),1.);}`;
const corners = [
	[-1, -1, -1],
	[1, -1, -1],
	[1, 1, -1],
	[-1, 1, -1],
	[-1, -1, 1],
	[1, -1, 1],
	[1, 1, 1],
	[-1, 1, 1],
];
const faces = [
	0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3, 0, 3,
	7, 0, 7, 4, 1, 5, 6, 1, 6, 2,
];
function rgb(color: string) {
	return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
}
export function StudioWorld({
	source,
	position,
}: {
	source: Source;
	position: number;
}) {
	const element = useRef<HTMLCanvasElement>(null),
		state = useRef({ source, position });
	state.current = { source, position };
	const [report, setReport] = useState("Checking graphics capability…"),
		[quality, setQuality] = useState("standard"),
		[generation, reload] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: resolution changes and WebGL context restoration require new GPU resources.
	useEffect(() => {
		const canvas = element.current;
		if (!canvas) return;
		const gl = canvas.getContext("webgl2", { antialias: false });
		if (!gl) {
			setReport("WebGL 2 unavailable here. The 2D scene remains available.");
			return;
		}
		let frame = 0,
			active = true,
			x = 0,
			z = 0;
		const pressed = new Set<string>();
		const program = gl.createProgram(),
			buffer = gl.createBuffer();
		if (!program || !buffer) return;
		const shaders: WebGLShader[] = [];
		for (const [type, code] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(type);
			if (!shader) continue;
			shaders.push(shader);
			gl.shaderSource(shader, code);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			for (const sh of shaders) gl.deleteShader(sh);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			setReport("The browser could not initialize this render profile.");
			return;
		}
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram binds the linked shader.
		gl.useProgram(program);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array(faces.flatMap((i) => corners[i])),
			gl.STATIC_DRAW,
		);
		const attr = gl.getAttribLocation(program, "corner");
		gl.enableVertexAttribArray(attr);
		gl.vertexAttribPointer(attr, 3, gl.FLOAT, false, 0, 0);
		const loc = (n: string) => gl.getUniformLocation(program, n),
			uniform = {
				center: loc("center"),
				size: loc("size"),
				angle: loc("angle"),
				camera: loc("camera"),
				color: loc("color"),
			};
		gl.enable(gl.DEPTH_TEST);
		let start = performance.now(),
			count = 0,
			previous = start;
		function draw(now: number) {
			if (!gl || !canvas || !active) return;
			const speed = Math.min(0.1, (now - previous) / 1000) * 3;
			previous = now;
			x = Math.max(
				-6,
				Math.min(
					6,
					x + speed * (Number(pressed.has("d")) - Number(pressed.has("a"))),
				),
			);
			z = Math.max(
				-2,
				Math.min(
					4,
					z + speed * (Number(pressed.has("s")) - Number(pressed.has("w"))),
				),
			);
			const { source: s, position: t } = state.current;
			const [r, g, b] = rgb(s.background);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(r, g, b, 1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.uniform2f(uniform.camera, x, z);
			for (const l of s.layers) {
				const depth = 3 + l.depth * 0.7,
					px = l.x + (l.endX - l.x) * t,
					py = l.y + (l.endY - l.y) * t;
				gl.uniform3f(
					uniform.center,
					(px / 50 - 1) * depth * 0.9,
					(1 - py / 50) * depth * 0.52,
					-depth,
				);
				gl.uniform1f(uniform.size, (l.size * depth) / 270);
				gl.uniform1f(uniform.angle, t * Math.PI + l.depth);
				gl.uniform3fv(uniform.color, rgb(l.color));
				gl.drawArrays(gl.TRIANGLES, 0, faces.length);
			}
			if (++count === 30) {
				setReport(
					`WebGL 2 · ${canvas.width} × ${canvas.height} · ${((now - start) / count).toFixed(1)} ms/frame (browser measurement)`,
				);
			}
			frame = requestAnimationFrame(draw);
		}
		const down = (e: KeyboardEvent) => {
			const k = e.key.toLowerCase();
			if (["w", "a", "s", "d"].includes(k)) {
				e.preventDefault();
				pressed.add(k);
			}
		};
		const up = (e: KeyboardEvent) => pressed.delete(e.key.toLowerCase()),
			blur = () => pressed.clear();
		const lost = (e: Event) => {
			e.preventDefault();
			active = false;
			cancelAnimationFrame(frame);
			setReport("Graphics context lost. Waiting for restoration.");
		};
		const restored = () => reload((i) => i + 1);
		canvas.addEventListener("keydown", down);
		canvas.addEventListener("keyup", up);
		canvas.addEventListener("blur", blur);
		canvas.addEventListener("webglcontextlost", lost);
		canvas.addEventListener("webglcontextrestored", restored);
		frame = requestAnimationFrame(draw);
		return () => {
			active = false;
			cancelAnimationFrame(frame);
			canvas.removeEventListener("keydown", down);
			canvas.removeEventListener("keyup", up);
			canvas.removeEventListener("blur", blur);
			canvas.removeEventListener("webglcontextlost", lost);
			canvas.removeEventListener("webglcontextrestored", restored);
			for (const sh of shaders) gl.deleteShader(sh);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
		};
	}, [quality, generation]);
	return (
		<section aria-label="Procedural 3D preview">
			<label>
				3D quality
				<select value={quality} onChange={(e) => setQuality(e.target.value)}>
					<option value="standard">Standard</option>
					<option value="low">Low resolution</option>
				</select>
			</label>
			<canvas
				aria-label="3D block scene. Focus to move with W A S D."
				ref={element}
				tabIndex={0}
				width={quality === "standard" ? 960 : 480}
				height={quality === "standard" ? 540 : 270}
				className="studio-preview"
			/>
			<small>{report}. Focus the view and use W A S D to move.</small>
		</section>
	);
}
