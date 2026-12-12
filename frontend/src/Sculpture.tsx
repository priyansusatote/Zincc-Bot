import { useEffect, useRef } from "react";

// One strip per ring, joined by degenerate triangles. No model or texture downloads.
const vertex = `#version 300 es
uniform vec2 tilt;
uniform float aspect;
out vec3 normal;
out vec3 position;
out float flute;
mat2 rotation(float a) {
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
vec3 curve(float u){
  return vec3((2.+cos(3.*u))*vec2(cos(2.*u),sin(2.*u)),1.22*sin(3.*u));
}
vec3 orient(vec3 v) {
  v.xy=rotation(.34+tilt.x)*v.xy;
  v.yz=rotation(.66+tilt.y)*v.yz;
  v.xz=rotation(-.35)*v.xz;
  return v;
}
void main(){
  int index=gl_VertexID % 100;
  int edge=clamp(index-1,0,97);
  float u=float(gl_VertexID/100 + edge%2)*6.2831853/200.;
  float v=float(edge/2)*6.2831853/48.;
  vec3 mid=curve(u);
  vec3 t=normalize(curve(u+.001)-curve(u-.001));
  vec3 b=normalize(cross(t,mid));
  vec3 a=cross(b,t);
  vec3 n=a*cos(v)+b*sin(v);
  position=orient(mid+.73*n);
  normal=orient(n);
  flute=16.*v+8.*u;
  gl_Position=vec4(position.xy*vec2(.262,.262*aspect),-position.z*.14,1.-position.z*.043);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 normal;
in vec3 position;
in float flute;
out vec4 color;
float light(float d,float width){return exp(-abs(d)/width);}
void main(){
  vec3 n=normalize(normal);
  vec3 eye=normalize(vec3(-position.xy,23.-position.z));
  vec3 r=reflect(-eye,n);
  float band=r.y+.34*r.x+.22*r.z+.036*sin(flute);
  float sheen=pow(1.-max(dot(eye,n),0.),2.);
  vec3 ink=vec3(.024,.095,.115), sea=vec3(.045,.52,.51), ice=vec3(.68,1.,.9);
  vec3 c=mix(ink,sea,.45+.4*r.x);
  c+=ice*(.82*light(band-.43,.31)+.47*light(band-.39,.045));
  c+=vec3(.7,.66,.93)*light(band+.5,.13);
  c+=vec3(1.,.64,.32)*light(band+.76,.052);
  c+=vec3(.29,.98,.98)*light(band-.97,.096);
  c*=.93+.07*cos(flute);
  c=mix(c,ice,sheen*.8);
  color=vec4(c*smoothstep(-4.5,1.6,position.z)*.82+c*.28,1.);
}`;

function createProgram(gl: WebGL2RenderingContext) {
	const program = gl.createProgram();
	if (!program) return null;
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) {
			gl.deleteProgram(program);
			return null;
		}
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL API to bind the linked shader, unrelated to React hooks.
		gl.useProgram(program);
		return program;
	}
	gl.deleteProgram(program);
	return null;
}

export default function Sculpture() {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const canvas = ref.current,
			host = canvas?.parentElement;
		if (!canvas || !host) return;
		const gl = canvas.getContext("webgl2", {
			alpha: true,
			antialias: true,
			powerPreference: "low-power",
		});
		if (!gl) return;
		const program = createProgram(gl);
		if (!program) return;

		gl.enable(gl.DEPTH_TEST);
		const tilt = gl.getUniformLocation(program, "tilt");
		const aspect = gl.getUniformLocation(program, "aspect");
		let x = 0,
			y = 0,
			dx = 0,
			dy = 0,
			phase = 0,
			last = 0,
			frame = 0,
			visible = false;
		const root = document.documentElement;
		function draw(now: number) {
			if (!canvas || !gl) return;
			const moving = root.dataset.motion === "on";
			if (moving) frame = requestAnimationFrame(draw);
			if (moving && last && now - last < 33) return;
			phase += Math.min(64, now - last) * 0.00036;
			last = now;
			x += (dx - x) * 0.12;
			y += (dy - y) * 0.12;
			gl.uniform2f(
				tilt,
				moving ? x + 0.28 * Math.sin(phase) : 0,
				moving ? y + 0.21 * Math.cos(phase * 0.8) : 0,
			);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 20000);
			if (!canvas.dataset.rendered) canvas.dataset.rendered = "true";
		}
		function refresh() {
			cancelAnimationFrame(frame);
			if (!gl || !canvas || !visible || document.hidden || gl.isContextLost())
				return;
			const ratio = Math.min(1.6, devicePixelRatio);
			canvas.width = Math.min(960, Math.ceil(canvas.clientWidth * ratio));
			canvas.height = Math.min(620, Math.ceil(canvas.clientHeight * ratio));
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.uniform1f(
				aspect,
				canvas.clientWidth / Math.max(1, canvas.clientHeight),
			);
			last = 0;
			frame = requestAnimationFrame(draw);
		}
		function move(event: PointerEvent) {
			if (
				!host ||
				event.pointerType === "touch" ||
				root.dataset.motion !== "on"
			)
				return;
			const b = host.getBoundingClientRect();
			dx = ((event.clientX - b.x) / b.width - 0.5) * 0.95;
			dy = ((event.clientY - b.y) / b.height - 0.5) * 0.9;
		}
		function reset() {
			dx = dy = 0;
		}
		function lost() {
			cancelAnimationFrame(frame);
			if (canvas) delete canvas.dataset.rendered;
		}
		const size = new ResizeObserver(refresh),
			motion = new MutationObserver(refresh);
		const view = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			refresh();
		});
		view.observe(canvas);
		size.observe(canvas);
		motion.observe(root, {
			attributes: true,
			attributeFilter: ["data-motion"],
		});
		host.addEventListener("pointermove", move);
		host.addEventListener("pointerleave", reset);
		document.addEventListener("visibilitychange", refresh);
		canvas.addEventListener("webglcontextlost", lost);
		return () => {
			cancelAnimationFrame(frame);
			size.disconnect();
			view.disconnect();
			motion.disconnect();
			document.removeEventListener("visibilitychange", refresh);
			host.removeEventListener("pointermove", move);
			host.removeEventListener("pointerleave", reset);
			canvas.removeEventListener("webglcontextlost", lost);
			gl.deleteProgram(program);
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		};
	}, []);
	return <canvas className="sculpture" inert ref={ref} />;
}
