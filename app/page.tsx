import { PageHeader } from "@/components/ui";

export default function OverviewPage() {
  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle="Sense → Decide → Act → Learn · closed-loop status"
      />
      <div className="p-8">
        <p className="text-sm text-muted">Overview KPIs land in M6.</p>
      </div>
    </div>
  );
}
