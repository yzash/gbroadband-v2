import { PageHeader } from "@/components/ui";
import { OverviewView } from "@/components/OverviewView";
import { ResetButton } from "@/components/ResetButton";

export const dynamic = "force-dynamic";

export default function OverviewPage() {
  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle="Sense → Decide → Act → Learn · closed-loop status"
        right={<ResetButton />}
      />
      <OverviewView />
    </div>
  );
}
