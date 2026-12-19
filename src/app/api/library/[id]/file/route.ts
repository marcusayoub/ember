import fs from "node:fs";
import { NextResponse } from "next/server";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { resolveFile } from "@/server/files";
import { withSession } from "@/server/http";
import { getLibraryItem } from "@/server/services/library";

export const dynamic = "force-dynamic";

export const GET = withSession(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const item = getLibraryItem(makeCtx(getDb()), Number(id));
  const full = item?.filePath ? resolveFile(item.filePath) : null;
  if (!item || !full) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = fs.readFileSync(full);
  return new NextResponse(body, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="library-${item.id}.pdf"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=0",
    },
  });
});
