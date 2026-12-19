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
