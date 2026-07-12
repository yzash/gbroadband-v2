import { PageHeader } from "@/components/ui";
export default function DebugDataPage() {
  return (
    <div>
      <PageHeader title="Debug · Data" subtitle="Row counts & distributions" />
      <div className="p-8"><p className="text-sm text-muted">Lands in M1 after seeding.</p></div>
    </div>
  );
}
