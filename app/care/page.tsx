import { PageHeader } from "@/components/ui";
import { CareQueue } from "@/components/CareQueue";
import { RankDiffBadge } from "@/components/RankDiffBadge";

export const dynamic = "force-dynamic";

export default function CarePage() {
  return (
    <div>
      <PageHeader
        title="Care & Retention"
        subtitle="Ranked intervention queue — scored, explainable, gated"
        right={<RankDiffBadge />}
      />
      <CareQueue />
    </div>
  );
}
