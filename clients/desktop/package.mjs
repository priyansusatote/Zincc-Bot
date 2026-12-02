import { spawnSync } from "node:child_process";
import { mkdir, copyFile, mkdtemp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
if (!process.env.JAVA_HOME) throw Error("Set JAVA_HOME to the pinned JDK.");
const target = join(root, "target");
await mkdir(target, { recursive: true });
const build = await mkdtemp(join(target, "desktop-"));
const classes = join(build, "classes"),
	payload = join(build, "payload");
await mkdir(classes);
await mkdir(join(payload, "runner"), { recursive: true });
function jdk(tool, args) {
	const bin = resolve(
		process.env.JAVA_HOME,
		"bin",
		tool + (process.platform === "win32" ? ".exe" : ""),
	);
	const result = spawnSync(bin, args, { stdio: "inherit" });
	if (result.error || result.status !== 0)
		throw Error(tool + " failed: " + (result.error?.message ?? result.status));
}
jdk("javac", [
	"--release",
	"21",
	"-encoding",
	"UTF-8",
	"-d",
	classes,
	join(root, "clients/desktop/ZinccDesktop.java"),
]);
jdk("jar", [
	"--create",
	"--file",
	join(payload, "desktop.jar"),
	"--main-class",
	"ZinccDesktop",
	"-C",
	classes,
	".",
]);
for (const name of [
	"local.mjs",
	"engine-job.mjs",
	"chatgpt-plan.mjs",
	"paint.mjs",
	"paint.ps1",
	"PaintDriver.cs",
])
	await copyFile(
		join(root, "frontend/runner", name),
		join(payload, "runner", name),
	);
jdk("java", ["-jar", join(payload, "desktop.jar"), "--check"]);
jdk("jpackage", [
	"--type",
	"app-image",
	"--dest",
	build,
	"--input",
	payload,
	"--name",
	"Zincc Desktop",
	"--app-version",
	"0.13.0",
	"--main-jar",
	"desktop.jar",
	"--add-modules",
	"java.base,java.desktop",
]);
console.log("Packaged desktop client in " + build);
