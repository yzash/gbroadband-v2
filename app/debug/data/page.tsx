import { PageHeader, Card, SectionLabel } from "@/components/ui";
import { getDebugData } from "@/lib/queries";
import { absoluteTime } from "@/lib/format";
import { ResetButton } from "@/components/ResetButton";

export const dynamic = "force-dynamic";

export default function DebugDataPage() {
  const data = getDebugData();

  return (
    <div>
      <PageHeader
        title="Debug · Data"
        subtitle="Row counts & key distributions — sanity check after seeding"
        right={<ResetButton />}
      />
      <div className="space-y-8 p-8">
        <div className="mono text-xs text-muted">
          seed &quot;now&quot; = {absoluteTime(data.now)}
        </div>

        <div>
          <SectionLabel>ROW COUNTS</SectionLabel>
          <Card>
            <table className="w-full text-sm">
              <tbody>
                {data.counts.map((c, i) => (
                  <tr
                    key={c.table}
                    className={i % 2 ? "bg-paper" : "bg-white"}
                    style={{ borderTop: i ? "1px solid var(--rule)" : undefined }}
                  >
                    <td className="mono px-4 py-2 text-muted">{c.table}</td>
                    <td className="mono px-4 py-2 text-right tnum">
                      {c.count.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div>
          <SectionLabel>DISTRIBUTIONS</SectionLabel>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {data.distributions.map((d) => (
              <Card key={d.label} className="p-4">
                <div className="mb-3 font-display text-sm font-semibold">
                  {d.label}
                </div>
                <dl className="space-y-2">
                  {d.rows.map((r) => (
                    <div key={r.k} className="flex items-baseline justify-between gap-3">
                      <dt className="text-xs text-muted">{r.k}</dt>
                      <dd className="mono text-sm tnum">{r.v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
