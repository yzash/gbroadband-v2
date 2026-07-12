import { PageHeader } from "@/components/ui";
import { LearnView } from "@/components/LearnView";

export const dynamic = "force-dynamic";

export default function LearnPage() {
  return (
    <div>
      <PageHeader
        title="Learn"
        subtitle="Approved outcomes feed back — scores re-rank, lift is measured against a holdout"
      />
      <LearnView />
    </div>
  );
}
