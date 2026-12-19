import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.ENCRYPTION_KEY ??= "0".repeat(64);
// Files, backups and exports written by tests go to a throwaway folder, never the real data folder.
process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), "pp-test-"));
