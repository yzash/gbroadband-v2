import { NextRequest, NextResponse } from "next/server";
import { runLearnCycle } from "@/lib/learn";
import { actorFromRole, isRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const role = isRole(body.role) ? body.role : "cx_ops";
  const result = runLearnCycle(actorFromRole(role));
  return NextResponse.json({ ok: true, ...result });
}
