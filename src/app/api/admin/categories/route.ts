import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CATEGORY_SLUG, isCategorySlug, isUuid, makeCategorySlug, validateCategoryInput } from "@/lib/category-catalog";

async function requireAdmin() {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, response: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }) };
  const { data: profile, error: profileError } = await supabase.from("profiles").select("app_role").eq("id", user.id).maybeSingle();
  if (profileError || profile?.app_role !== "admin") return { supabase, response: NextResponse.json({ error: "Chỉ admin mới được quản lý danh mục." }, { status: 403 }) };
  return { supabase, response: null };
}

function refreshCategoryPaths(slug: string) {
  revalidatePath("/");
  revalidatePath("/posts");
  revalidatePath("/about");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/categories");
  revalidatePath("/dashboard/write");
  revalidatePath(`/category/${slug}`);
  revalidatePath("/posts/[slug]", "page");
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const body: unknown = await request.json().catch(() => null);
  const input = validateCategoryInput(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  const slug = makeCategorySlug(input.name);
  if (!isCategorySlug(slug)) return NextResponse.json({ error: "Tên danh mục chưa tạo được đường dẫn hợp lệ. Vui lòng chọn tên khác." }, { status: 400 });
  const { data, error } = await auth.supabase.from("categories")
    .insert({ name: input.name, slug, description: input.description })
    .select("id,slug").single();
  if (error) {
    console.error("[categories.create]", error);
    return NextResponse.json({ error: error.code === "23505" ? "Đường dẫn danh mục đã tồn tại. Hãy chọn tên khác." : "Không thể tạo danh mục. Kiểm tra quyền và cấu hình Supabase." }, { status: error.code === "23505" ? 409 : 500 });
  }
  refreshCategoryPaths(data.slug);
  return NextResponse.json({ ok: true, category: data });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null) as { id?: unknown } | null;
  if (!isUuid(body?.id)) return NextResponse.json({ error: "Danh mục không hợp lệ." }, { status: 400 });
  const input = validateCategoryInput(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  // Preserve slug and all existing article URLs when renaming.
  const { data, error } = await auth.supabase.from("categories")
    .update({ name: input.name, description: input.description }).eq("id", body.id)
    .select("id,slug").maybeSingle();
  if (error) {
    console.error("[categories.update]", error);
    return NextResponse.json({ error: "Không thể cập nhật danh mục." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Không tìm thấy danh mục." }, { status: 404 });
  refreshCategoryPaths(data.slug);
  return NextResponse.json({ ok: true, category: data });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null) as { id?: unknown } | null;
  if (!isUuid(body?.id)) return NextResponse.json({ error: "Danh mục không hợp lệ." }, { status: 400 });
  // Check all posts (including drafts and trash); the RESTRICT foreign key also
  // protects against a concurrent post creation between this check and deletion.
  const { count, error: countError } = await auth.supabase.from("posts").select("id", { count: "exact", head: true }).eq("category_id", body.id);
  if (countError || count === null) return NextResponse.json({ error: "Không thể kiểm tra bài viết trong danh mục." }, { status: 500 });
  if (count > 0) return NextResponse.json({ error: "Hãy chuyển toàn bộ bài viết sang danh mục khác trước khi xóa." }, { status: 409 });
  const { data, error } = await auth.supabase.from("categories").delete().eq("id", body.id)
    .neq("slug", DEFAULT_CATEGORY_SLUG).select("id,slug").maybeSingle();
  if (error) {
    console.error("[categories.delete]", error);
    return NextResponse.json({ error: error.code === "23503" ? "Danh mục vẫn có bài viết." : "Không thể xóa danh mục." }, { status: error.code === "23503" ? 409 : 500 });
  }
  if (!data) return NextResponse.json({ error: "Danh mục không tồn tại hoặc là danh mục mặc định." }, { status: 409 });
  refreshCategoryPaths(data.slug);
  return NextResponse.json({ ok: true });
}
