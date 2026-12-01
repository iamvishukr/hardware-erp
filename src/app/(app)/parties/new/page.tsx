import { saveParty } from "@/app/actions/manage";
import { PartyFields } from "@/components/PartyFields";
import { StateForm } from "@/components/StateForm";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Add party" };

export default async function NewPartyPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add customer, contractor or supplier" />
      <StateForm action={saveParty} submitLabel="Save party" className="card space-y-4 p-4">
        <PartyFields defaultKind={sp.kind} />
      </StateForm>
    </div>
  );
}
