import { NextRequest, NextResponse } from "next/server";
import { createProposal } from "@/lib/proposals";
import { actorFromRole, isRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const role = isRole(body.role) ? body.role : "cx_ops";
  if (!body.kind || !body.target_ref) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }
  const id = createProposal(
    {
      kind: body.kind,
      target_ref: body.target_ref,
      payload: body.payload ?? {},
      rationale: body.rationale ?? "",
    },
    actorFromRole(role),
  );
  return NextResponse.json({ ok: true, id });
}
