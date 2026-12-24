import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import { setTestIntegrations } from "@/integrations/registry";
import { saveTokens } from "@/integrations/tokens";
import { setPassphrase, createSession } from "@/server/auth";
import { openDb } from "@/server/db";
import { exercises, goals, journalEntries, oauthTokens, sessions, workoutRoutines, memories, workoutPlans } from "@/server/db/schema";
import { saveFile, filesDir } from "@/server/files";
import { tick } from "@/server/jobs";
import { backupNow, backupsDir, BACKUPS_KEPT, deleteEverything, exportZip } from "@/server/services/data";
import { getSettings } from "@/server/settings";
import { testDb } from "./helpers";

/** Reads a zip made by makeZip back into a name to content map. */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const crc = buf.readUInt32LE(i + 14);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    const start = i + 30 + nameLen + extra;
    const raw = buf.subarray(start, start + size);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    expect(zlib.crc32(data) >>> 0).toBe(crc);
    out.set(name, data);
    i = start + size;
  }
  return out;
}

beforeEach(() => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pp-data-"));
});

describe("export", () => {
  it("contains the data and files but never secrets", async () => {
    const db = testDb();
    await setPassphrase(db, "a long enough passphrase", "Europe/London");
    createSession(db, new Date());
    saveTokens(db, "google", { accessToken: "secret access", refreshToken: "secret refresh", expiresIn: 3600 });
    db.insert(goals).values({ title: "Run a marathon", area: "Physical" }).run();
    db.insert(journalEntries).values({ date: "2026-12-18", text: "My own words" }).run();
    db.insert(workoutRoutines).values({ name: "Legs", details: "+ Core", days: [5] }).run();
    db.insert(memories).values({ text: "Plans the week on Sunday", topic: "preference", source: "user" }).run();
    db.insert(workoutPlans).values({ date: "2026-12-16", details: "Bench press 3 x 5 at 75 kg" }).run();
    const name = saveFile(Buffer.from("%PDF-1.4 test"), "pdf");
    const files = unzip(exportZip(db));
    const json = files.get("data.json")!.toString("utf8");
    const data = JSON.parse(json);
    expect(data.goals[0].title).toBe("Run a marathon");
    expect(data.journal_entries[0].text).toBe("My own words");
    expect(data.memories[0]).toMatchObject({ text: "Plans the week on Sunday", topic: "preference" });
    expect(data.workout_plans[0]).toMatchObject({ details: "Bench press 3 x 5 at 75 kg" });
    // List formats live beside the tasks, so an export carries them too.
    expect(data.task_marks).toEqual([]);
    expect(data.day_plans).toEqual([]);
    expect(data.format_tries).toEqual([]);
    expect(data.workout_routines[0]).toMatchObject({ name: "Legs", details: "+ Core", days: [5] });
    expect(files.get(`files/${name}`)?.toString()).toBe("%PDF-1.4 test");
    expect(json).not.toContain("secret");
    expect(json).not.toContain("argon2");
    expect(data.oauth_tokens).toBeUndefined();
    expect(data.sessions).toBeUndefined();
    expect(data.settings.passphraseHash).toBeUndefined();
  });
});

describe("delete everything", () => {
  it("wipes rows, files and tokens, revokes, and returns to setup", async () => {
    const db = testDb();
    const revoked: string[] = [];
    const fake = { revoke: async (t: string) => void revoked.push(t) };
    setTestIntegrations({ google: fake as never, whoop: null });
    try {
      await setPassphrase(db, "a long enough passphrase", "Europe/London");
      createSession(db, new Date());
      saveTokens(db, "google", { accessToken: "a", refreshToken: "r", expiresIn: 3600 });
      db.insert(goals).values({ title: "Goal", area: "Physical" }).run();
      saveFile(Buffer.from("x"), "pdf");
      await deleteEverything(db);
      expect(revoked).toEqual(["r"]);
      expect(db.select().from(goals).all()).toHaveLength(0);
      expect(db.select().from(sessions).all()).toHaveLength(0);
      expect(db.select().from(oauthTokens).all()).toHaveLength(0);
      expect(getSettings(db).passphraseHash).toBeNull();
      // A fresh install still has the exercise catalog.
      expect(db.select().from(exercises).all().length).toBeGreaterThan(10);
      expect(fs.existsSync(filesDir()) ? fs.readdirSync(filesDir()) : []).toHaveLength(0);
    } finally {
      setTestIntegrations(undefined);
    }
  });
});

describe("nightly backup", () => {
  it("copies a readable database and keeps the newest seven", async () => {
    const file = path.join(process.env.DATA_DIR!, "live.db");
    const db = openDb(file);
    db.insert(goals).values({ title: "Backed up", area: "Academic" }).run();
    for (let d = 1; d <= 9; d++) await backupNow(db, `2026-12-${String(d).padStart(2, "0")}`);
    const kept = fs.readdirSync(backupsDir()).sort();
    expect(kept).toHaveLength(BACKUPS_KEPT);
    expect(kept[0]).toBe("app-2026-12-03.db");
    const copy = new Database(path.join(backupsDir(), "app-2026-12-09.db"), { readonly: true });
    expect(copy.prepare("SELECT title FROM goals").all()).toEqual([{ title: "Backed up" }]);
    copy.close();
    db.$client.close();
  });

  it("runs once a night from three in the morning local time", async () => {
    const db = testDb("Asia/Dubai");
    // 22:30 UTC is 02:30 in Dubai: too early.
    expect(await tick(db, new Date("2026-12-17T22:30:00Z"))).not.toContain("backup:2026-12-18");
    expect(await tick(db, new Date("2026-12-17T23:05:00Z"))).toContain("backup:2026-12-18");
    expect(await tick(db, new Date("2026-12-17T23:30:00Z"))).not.toContain("backup:2026-12-18");
  });
});
