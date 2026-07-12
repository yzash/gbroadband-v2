import { NextResponse } from "next/server";
import { getCabinetDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const detail = getCabinetDetail(Number(params.id));
  if (!detail)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(detail);
}
