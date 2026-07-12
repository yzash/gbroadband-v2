import { PageHeader } from "@/components/ui";
import { AskChat } from "@/components/ge/AskChat";

export const dynamic = "force-dynamic";

export default function AskPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Ask"
        subtitle="Conversational analytics, grounded on the SDAL database"
      />
      <div className="min-h-0 flex-1">
        <AskChat />
      </div>
    </div>
  );
}
