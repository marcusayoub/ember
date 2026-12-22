import fs from "node:fs";
import path from "node:path";
import { randomToken } from "./crypto";
import { env } from "./env";

/** Uploaded files live in DATA_DIR/files under random names. Stored paths are relative to that folder. */
export function filesDir(): string {
  const dir = path.join(/*turbopackIgnore: true*/ env().dataDir, "files");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveFile(buf: Uint8Array, ext: string): string {
  const name = `${randomToken(16).replace(/[^a-zA-Z0-9]/g, "").slice(0, 24)}.${ext}`;
  fs.writeFileSync(path.join(/*turbopackIgnore: true*/ filesDir(), name), buf, { mode: 0o600 });
  return name;
}

/** Resolves a stored name, refusing anything that would leave the files folder. */
export function resolveFile(name: string): string | null {
  if (!/^[a-zA-Z0-9]+\.[a-z0-9]+$/.test(name)) return null;
  const full = path.join(/*turbopackIgnore: true*/ filesDir(), name);
  return fs.existsSync(full) ? full : null;
}

export function removeFile(name: string | null): void {
  if (!name) return;
  const full = resolveFile(name);
  if (full) fs.rmSync(full, { force: true });
}

/** Marks a file as just let go of, so the orphan sweep keeps it for the whole undo window from now. */
export function touchFile(name: string | null, now: Date): void {
  if (!name) return;
  const full = resolveFile(name);
  if (full) fs.utimesSync(/*turbopackIgnore: true*/ full, now, now);
}

/** Removes files no row refers to that were last touched before the cutoff. Returns how many went. */
export function removeOrphanFiles(referenced: Set<string>, cutoff: Date): number {
  let removed = 0;
  for (const name of fs.readdirSync(/*turbopackIgnore: true*/ filesDir())) {
    if (referenced.has(name)) continue;
    const full = resolveFile(name);
    if (full && fs.statSync(/*turbopackIgnore: true*/ full).mtime < cutoff) {
      fs.rmSync(full, { force: true });
      removed += 1;
    }
  }
  return removed;
}
