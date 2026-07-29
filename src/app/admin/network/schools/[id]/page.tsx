import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SchoolForm } from "@/components/admin/NetworkManagerForms";
import type { School } from "@/lib/supabase/types";

type PageProps = { params: Promise<{ id: string }> };

export default async function EditSchoolPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: school } = await supabase.from("schools").select("*").eq("id", id).single();

  if (!school) notFound();

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">Edit School</h1>
      <SchoolForm school={school as School} />
    </div>
  );
}
