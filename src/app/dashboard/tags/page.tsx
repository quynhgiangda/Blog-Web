import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getTagCatalog } from "@/services/tag.service";
import TagManager from "@/components/dashboard/TagManager";

export const dynamic = "force-dynamic";

export default async function TagsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("app_role").eq("id", user.id).maybeSingle();
  if (profile?.app_role !== "admin") redirect("/");
  const { rows, error } = await getTagCatalog(supabase);

  return (
    <main className="min-h-full bg-cream px-4 py-7 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard" className="text-sm font-medium text-[#64806f] hover:underline">← Về Dashboard</Link>
        <h1 className="mt-4 font-serif text-3xl text-[#3a2520] sm:text-4xl">Quản lý tags</h1>
        {error ? <p role="alert" className="mt-5 rounded-xl border border-rose-100 bg-white p-4 text-sm text-rose-700">Không thể tải tags. Vui lòng kiểm tra cấu hình Supabase và tải lại trang.</p> : <TagManager rows={rows} />}
      </div>
    </main>
  );
}
