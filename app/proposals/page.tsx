import { PageHeader } from "@/components/ui";
import { ProposalsAudit } from "@/components/ProposalsAudit";

export const dynamic = "force-dynamic";

export default function ProposalsPage() {
  return (
    <div>
      <PageHeader
        title="Proposals & Audit"
        subtitle="Every action gated, decided, and recorded — the accountability trail"
      />
      <ProposalsAudit />
    </div>
  );
}
