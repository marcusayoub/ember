import { getDb } from "@/server/db";
import { withSession } from "@/server/http";
import { exportZip } from "@/server/services/data";

export const dynamic = "force-dynamic";

export const GET = withSession(async () => {
  const now = new Date();
  const zip = exportZip(getDb(), now);
  return new Response(new Uint8Array(zip), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="personal-platform-${now.toISOString().slice(0, 10)}.zip"`,
      "cache-control": "no-store",
    },
  });
});
