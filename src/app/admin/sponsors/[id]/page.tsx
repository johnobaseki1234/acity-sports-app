import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { SponsorForm } from "@/components/admin/SponsorForm";
import type { SponsorSlot } from "@/lib/supabase/types";

export default async function EditSponsorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: sponsor } = await supabase.from("sponsor_slots").select("*").eq("id", id).single();
  if (!sponsor) notFound();

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">Edit Sponsor</h1>
      <SponsorForm sponsor={sponsor as SponsorSlot} />
    </div>
  );
}
