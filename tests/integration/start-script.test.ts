import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = path.resolve("scripts/start.mjs");
const children: ChildProcess[] = [];
const roots: string[] = [];

/** A fake project with a "build" whose server reports the folder it runs from, then stays up. */
function fakeProject(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pp-start-")));
  for (const dir of [".next/standalone", ".next/static/chunks", "public", "drizzle"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fakeBuild(root, "build-one");
  roots.push(root);
  return root;
}

function fakeBuild(root: string, id: string) {
  fs.writeFileSync(path.join(root, ".next/BUILD_ID"), id);
  fs.writeFileSync(
    path.join(root, ".next/standalone/server.js"),
    `require("node:fs").writeFileSync(process.env.REPORT, JSON.stringify({ dir: __dirname, id: ${JSON.stringify(id)}, dataDir: process.env.DATA_DIR })); setInterval(() => {}, 1000);`,
  );
  fs.writeFileSync(path.join(root, ".next/static/chunks", `${id}.js`), id);
}

async function start(root: string): Promise<{ child: ChildProcess; dir: string; id: string; dataDir: string }> {
  const report = path.join(root, `report-${children.length}.json`);
  const child = spawn(process.execPath, [script, "-p", "0"], { cwd: root, env: { ...process.env, REPORT: report, DATA_DIR: "./data" }, stdio: "ignore" });
  children.push(child);
  for (let i = 0; i < 100 && !fs.existsSync(report); i++) await new Promise((r) => setTimeout(r, 50));
  return { child, ...JSON.parse(fs.readFileSync(report, "utf8")) };
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return;
  const done = new Promise((r) => child.once("exit", r));
  child.kill("SIGTERM");
  await done;
}

afterEach(async () => {
  await Promise.all(children.splice(0).map(stop));
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("start script", () => {
  it("serves each build from its own copy, so a rebuild cannot change files under a running server", async () => {
    const root = fakeProject();
    const first = await start(root);
    expect(first.id).toBe("build-one");
    expect(first.dir).toBe(path.join(root, ".next-run/build-one"));
    expect(first.dataDir).toBe(path.join(root, "data"));
    expect(fs.existsSync(path.join(first.dir, ".next/static/chunks/build-one.js"))).toBe(true);

    // A rebuild replaces .next entirely while the first server keeps running.
    fs.rmSync(path.join(root, ".next"), { recursive: true });
    for (const dir of [".next/standalone", ".next/static/chunks"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
    fakeBuild(root, "build-two");
    expect(fs.readFileSync(path.join(first.dir, ".next/static/chunks/build-one.js"), "utf8")).toBe("build-one");

    // A second server (a restart, or a test run) gets the new build and leaves the first one's copy alone.
    const second = await start(root);
    expect(second.id).toBe("build-two");
    expect(second.dir).toBe(path.join(root, ".next-run/build-two"));
    expect(fs.existsSync(path.join(first.dir, ".next/static/chunks/build-one.js"))).toBe(true);

    // Once the first server stops, its copy is cleaned up by the next start.
    await stop(first.child);
    await stop(second.child);
    await start(root);
    expect(fs.readdirSync(path.join(root, ".next-run")).sort()).toEqual(["build-two"]);
  }, 20_000);
});
