// Starts the production server from the standalone build, as Next recommends for output: "standalone".
// Usage: npm start [-- -p PORT]
//
// The server never runs from .next itself. Each build is copied once into .next-run/<build id>
// and served from there, so a later `npm run build` (or a test run) cannot change the files
// under a running server. A restart picks up the newest build. Copies no running server uses
// are removed on start.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next/standalone");
const buildIdFile = path.join(root, ".next/BUILD_ID");
if (!fs.existsSync(path.join(standalone, "server.js")) || !fs.existsSync(buildIdFile)) {
  console.error("No production build found. Run npm run build first.");
  process.exit(1);
}

const runs = path.join(root, ".next-run");
const buildId = fs.readFileSync(buildIdFile, "utf8").trim();
const snapshot = path.join(runs, buildId);
fs.mkdirSync(runs, { recursive: true });

if (!fs.existsSync(path.join(snapshot, ".ready"))) {
  // Build the copy under a temporary name and rename it, so a half made copy is never served.
  const tmp = path.join(runs, `.tmp-${buildId}-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.cpSync(standalone, tmp, { recursive: true, verbatimSymlinks: true });
  // The standalone server serves these from its own folder.
  for (const [from, to] of [
    [".next/static", ".next/static"],
    ["public", "public"],
    ["drizzle", "drizzle"],
  ]) {
    fs.rmSync(path.join(tmp, to), { recursive: true, force: true });
    fs.cpSync(path.join(root, from), path.join(tmp, to), { recursive: true });
  }
  // Another start of the same build may have finished first; keep its copy.
  if (fs.existsSync(path.join(snapshot, ".ready"))) {
    fs.rmSync(tmp, { recursive: true, force: true });
  } else {
    fs.rmSync(snapshot, { recursive: true, force: true });
    fs.writeFileSync(path.join(tmp, ".ready"), buildId);
    fs.renameSync(tmp, snapshot);
  }
}

// Mark the copy as in use while this server runs.
const pids = path.join(snapshot, ".pids");
fs.mkdirSync(pids, { recursive: true });
const pidFile = path.join(pids, String(process.pid));
fs.writeFileSync(pidFile, "");

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};
const inUse = (dir) => {
  try {
    return fs.readdirSync(path.join(dir, ".pids")).some((p) => alive(Number(p)));
  } catch {
    return false;
  }
};
for (const name of fs.readdirSync(runs)) {
  const dir = path.join(runs, name);
  if (dir === snapshot) continue;
  // A temporary copy from a start that is still running belongs to that start.
  const tmpOwner = /^\.tmp-.+-(\d+)$/.exec(name);
  if (tmpOwner ? !alive(Number(tmpOwner[1])) : !inUse(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

const env = { ...process.env };
if (fs.existsSync(path.join(root, ".env"))) process.loadEnvFile(path.join(root, ".env"));
Object.assign(env, process.env);
// The server changes into its own folder, so a relative data folder must be fixed here,
// or the data would land inside the build copy.
env.DATA_DIR = path.resolve(root, env.DATA_DIR ?? "./data");
const args = process.argv.slice(2);
const p = args.indexOf("-p");
if (p >= 0 && args[p + 1]) env.PORT = args[p + 1];
env.PORT ??= "3000";

const child = spawn(process.execPath, [path.join(snapshot, "server.js")], { env, stdio: "inherit" });
const release = () => fs.rmSync(pidFile, { force: true });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => {
  release();
  process.exit(code ?? 0);
});
