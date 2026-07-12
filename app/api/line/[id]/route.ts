import { NextResponse } from "next/server";
import { getLineDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const detail = getLineDetail(Number(params.id));
  if (!detail)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(detail);
}
