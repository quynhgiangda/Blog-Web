import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/category-catalog";
import { normalizeTag, validTagName } from "@/lib/tag-catalog";
import { getTagCatalog } from "@/services/tag.service";

async function requireAdmin() {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, response: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }) };
  const { data: profile, error: profileError } = await supabase.from("profiles").select("app_role").eq("id", user.id).maybeSingle();
  if (profileError || profile?.app_role !== "admin") return { supabase, response: NextResponse.json({ error: "Chỉ admin mới được quản lý tags." }, { status: 403 }) };
  return { supabase, response: null };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { rows, error } = await getTagCatalog(auth.supabase);
  return error
    ? NextResponse.json({ error: "Không thể tải danh sách tags." }, { status: 500 })
    : NextResponse.json({ tags: rows }, { headers: { "Cache-Control": "no-store" } });
}

async function mutate(request: Request, action: "create" | "rename" | "delete") {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const body = await request.json().catch(() => null) as { id?: unknown; name?: unknown } | null;
  const id = body?.id;
  const name = body?.name;
  if ((action !== "create" && !isUuid(id)) || (action !== "delete" && !validTagName(name))) {
    return NextResponse.json({ error: "Tên tag phải có từ 1 đến 80 ký tự." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("bb_manage_blog_tag", {
    p_action: action,
    p_id: action === "create" ? null : id,
    p_name: action === "delete" ? null : normalizeTag(name as string),
  });
  if (error) {
    console.error("[tags.manage]", error);
    return NextResponse.json({ error: "Không thể lưu thay đổi. Vui lòng thử lại." }, { status: error.code === "42501" ? 403 : 500 });
  }
  switch (data?.code) {
    case "duplicate": return NextResponse.json({ error: "Tên này đã được dùng bởi một tag (hoặc tên cũ của tag)." }, { status: 409 });
    case "in_use": return NextResponse.json({ error: "Hãy gỡ tag khỏi tất cả bài viết trước khi xóa." }, { status: 409 });
    case "missing": return NextResponse.json({ error: "Tag không còn tồn tại." }, { status: 404 });
    case "invalid": return NextResponse.json({ error: "Dữ liệu tag không hợp lệ." }, { status: 400 });
    case "ok": break;
    default: return NextResponse.json({ error: "Không thể xác nhận thay đổi." }, { status: 500 });
  }
  revalidatePath("/dashboard/tags");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/write");
  if (action === "rename") {
    revalidatePath("/");
    revalidatePath("/posts");
    revalidatePath("/posts/[slug]", "page");
    revalidatePath("/category/[id]", "page");
  }
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) { return mutate(request, "create"); }
export async function PATCH(request: Request) { return mutate(request, "rename"); }
export async function DELETE(request: Request) { return mutate(request, "delete"); }
