import { getAudit } from "@/lib/queries";

export const dynamic = "force-dynamic";

function csvCell(v: string): string {
  if (/[",\n]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
  return v;
}

export async function GET() {
  const entries = getAudit(5000);
  const header = ["id", "ts", "actor", "role", "action", "entity", "detail"];
  const lines = [header.join(",")];
  for (const e of entries) {
    lines.push(
      [
        String(e.id),
        e.ts,
        e.actor,
        e.role,
        e.action,
        e.entity,
        e.detail_json,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  const csv = lines.join("\n");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv",
      "content-disposition": 'attachment; filename="sdal-audit-log.csv"',
    },
  });
}
