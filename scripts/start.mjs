// Starts the production server from the standalone build, as Next recommends for output: "standalone".
// Usage: npm start [-- -p PORT]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next/standalone");
if (!fs.existsSync(path.join(standalone, "server.js"))) {
  console.error("No production build found. Run npm run build first.");
  process.exit(1);
}
// The standalone server serves these from its own folder.
for (const [from, to] of [
  [".next/static", ".next/standalone/.next/static"],
  ["public", ".next/standalone/public"],
  ["drizzle", ".next/standalone/drizzle"],
]) {
  fs.rmSync(path.join(root, to), { recursive: true, force: true });
  fs.cpSync(path.join(root, from), path.join(root, to), { recursive: true });
}

const env = { ...process.env };
if (fs.existsSync(path.join(root, ".env"))) process.loadEnvFile(path.join(root, ".env"));
Object.assign(env, process.env);
// The server changes into its own folder, so a relative data folder must be fixed here,
// or the data would land inside .next and be wiped by the next build.
env.DATA_DIR = path.resolve(root, env.DATA_DIR ?? "./data");
const args = process.argv.slice(2);
const p = args.indexOf("-p");
if (p >= 0 && args[p + 1]) env.PORT = args[p + 1];
env.PORT ??= "3000";

const child = spawn(process.execPath, [path.join(standalone, "server.js")], { env, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));
