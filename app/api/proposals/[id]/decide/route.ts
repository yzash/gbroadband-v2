import { NextRequest, NextResponse } from "next/server";
import { decideProposal, type Decision } from "@/lib/proposals";
import { actorFromRole, canApprove, isRole } from "@/lib/roles";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const body = await req.json().catch(() => ({}));
  const role = isRole(body.role) ? body.role : "cx_ops";
  const decision = body.decision as Decision;
  const proposalId = Number(params.id);

  const prop = getDb()
    .prepare("SELECT kind, status FROM proposals WHERE id = ?")
    .get(proposalId) as { kind: string; status: string } | undefined;
  if (!prop) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Server-side authorization — the accountable human's role must permit it.
  if (!canApprove(role, prop.kind)) {
    return NextResponse.json(
      { error: "role not authorized for this proposal kind" },
      { status: 403 },
    );
  }
  if (prop.status === "executed" || prop.status === "rejected") {
    return NextResponse.json(
      { error: `proposal already ${prop.status}` },
      { status: 409 },
    );
  }

  const result = decideProposal(
    proposalId,
    decision,
    actorFromRole(role),
    body.editedPayload,
  );
  return NextResponse.json(result);
}
