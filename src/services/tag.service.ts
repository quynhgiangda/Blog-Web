import { createClient } from "@/lib/supabase/server";
import type { BlogTag } from "@/lib/tag-catalog";

export async function getTagCatalog(supabase = createClient()) {
  const { data, error } = await supabase.rpc("bb_list_blog_tags");
  if (error) {
    console.error("[tags.list]", error);
    return { rows: [] as BlogTag[], error: true };
  }
  const rows = ((data ?? []) as BlogTag[]).map((row) => ({
    ...row,
    post_count: Number(row.post_count),
  }));
  return { rows, error: false };
}
