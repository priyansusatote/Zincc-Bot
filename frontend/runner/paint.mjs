import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { stat, realpath } from "node:fs/promises";
export async function openPaintGrant(folder) {
	const id = await stat(folder, { bigint: true });
	if (!id.isDirectory() || (await realpath(folder)) !== folder)
		throw Error("Invalid Paint folder grant");
	return async (signal) => {
		const now = await stat(folder, { bigint: true });
		if (
			now.dev !== id.dev ||
			now.ino !== id.ino ||
			(await realpath(folder)) !== folder
		)
			throw Error("Paint folder changed");
		return drawCar(folder, signal);
	};
}
export function drawCar(folder, signal) {
	signal.throwIfAborted();
	if (process.platform !== "win32") throw Error("Paint requires Windows");
	const host = join(
		process.env.SystemRoot,
		"System32",
		"WindowsPowerShell",
		"v1.0",
		"powershell.exe",
	);
	const script = fileURLToPath(new URL("./paint.ps1", import.meta.url));
	return new Promise((resolve, reject) => {
		const child = spawn(
			host,
			["-NoProfile", "-NonInteractive", "-File", script, "-Folder", folder],
			{
				stdio: ["pipe", "inherit", "inherit"],
				windowsHide: true,
			},
		);
		const pulse = () => {
			if (!child.stdin.destroyed && !child.stdin.writableEnded)
				child.stdin.write("lease\n");
		};
		const abort = () => child.stdin.end();
		const timer = setInterval(pulse, 500);
		signal.addEventListener("abort", abort, { once: true });
		child.stdin.on("error", () => {});
		pulse();
		child.once("error", reject);
		child.once("close", (code) => {
			clearInterval(timer);
			signal.removeEventListener("abort", abort);
			if (code === 0 && !signal.aborted) resolve(1);
			else reject(Error("Paint stopped before verification"));
		});
	});
}
