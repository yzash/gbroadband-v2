import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { seedDatabase } from "@/lib/seed";

export const dynamic = "force-dynamic";

// "Reset demo data" — re-runs the same deterministic seed routine (§5.2).
export async function POST() {
  try {
    const db = getDb();
    const { counts } = seedDatabase(db);
    return NextResponse.json({ ok: true, counts });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 },
    );
  }
}
