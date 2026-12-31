import { createClient } from "@/lib/supabase/server";
import { sortCategoryRecords, toCategoryOptions, type CategoryRecord } from "@/lib/category-catalog";

export async function getCategoryCatalog() {
  const supabase = createClient();
  const { data, error } = await supabase.from("categories")
    .select("id,name,slug,description,created_at")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    console.error("[categories.list]", error);
    return { records: [] as CategoryRecord[], error: true };
  }
  return { records: sortCategoryRecords((data ?? []) as CategoryRecord[]), error: false };
}

export async function getCategoryOptions() {
  const { records } = await getCategoryCatalog();
  return toCategoryOptions(records);
}
