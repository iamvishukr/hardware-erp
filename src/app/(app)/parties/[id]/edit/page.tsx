import { notFound } from "next/navigation";
import { saveParty } from "@/app/actions/manage";
import { PartyFields } from "@/components/PartyFields";
import { StateForm } from "@/components/StateForm";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getParty } from "@/lib/data";

export const metadata = { title: "Edit party" };

export default async function EditPartyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const party = await getParty(Number(id));
  if (!party) notFound();
  return (
    <div className="max-w-3xl">
      <PageHeader title={`Edit ${party.name}`} />
      <StateForm action={saveParty} submitLabel="Save changes" className="card space-y-4 p-4">
        <PartyFields party={party} />
      </StateForm>
    </div>
  );
}
