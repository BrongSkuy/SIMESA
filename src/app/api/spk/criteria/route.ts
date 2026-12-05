import { NextResponse } from "next/server";
import { db } from "@/db";
import { spkCriteria } from "@/db/schema";
import { ensureSpkDisciplineSchema } from "@/lib/spk-discipline-db";
import { getRequestAuth } from "@/lib/rbac-server";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canViewSpkConfig &&
    !authCtx.access.canViewGrades &&
    !authCtx.access.canViewLeaderboard
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSpkDisciplineSchema();
  const criteriaList = await db.select().from(spkCriteria).all();
  return NextResponse.json(criteriaList);
}
