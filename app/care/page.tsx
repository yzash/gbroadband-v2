import { PageHeader } from "@/components/ui";
export default function CarePage() {
  return (
    <div>
      <PageHeader title="Care & Retention" subtitle="Ranked intervention queue" />
      <div className="p-8"><p className="text-sm text-muted">Queue lands in M2.</p></div>
    </div>
  );
}
