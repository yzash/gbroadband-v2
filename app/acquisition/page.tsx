import { PageHeader } from "@/components/ui";
import { AcquisitionView } from "@/components/AcquisitionView";

export const dynamic = "force-dynamic";

export default function AcquisitionPage() {
  return (
    <div>
      <PageHeader
        title="Acquisition"
        subtitle="Build-propensity targeting across unserved zones"
      />
      <AcquisitionView />
    </div>
  );
}
