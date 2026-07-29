import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { ContentForm } from "@/components/admin/ContentForm";
import type { SiteContent } from "@/lib/supabase/types";

export default async function EditContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: content } = await supabase.from("site_content").select("*").eq("id", id).single();
  if (!content) notFound();

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">Edit Content</h1>
      <ContentForm content={content as SiteContent} />
    </div>
  );
}
