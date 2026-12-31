import Link from "next/link";
import { redirect } from "next/navigation";
import AutoRefresh from "@/components/common/AutoRefresh";
import { PostActions } from "@/components/dashboard/PostActions";
import { Pagination } from "@/components/ui/Pagination";
import { createClient } from "@/lib/supabase/server";
import { getAdminPostPage, getCategoryOptions, type AdminPostFilters } from "@/services/post.service";

export const dynamic = "force-dynamic";
const POSTS_PER_PAGE = 8;

type DashboardPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const params = await searchParams;
  const isTrash = params?.view === "trash";
  const query = typeof params?.q === "string" ? params.q.trim().slice(0, 150) : "";
  const status = !isTrash && (params?.status === "draft" || params?.status === "scheduled" || params?.status === "published")
    ? params.status
    : undefined;
  const requestedPage = Number(params?.page ?? "1");
  const currentPage = Math.max(
    Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1,
    1,
  );
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("app_role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.app_role !== "admin") {
    redirect("/");
  }

  const categories = await getCategoryOptions();
  const categorySlug = categories.find((category) => category.value === params?.category)?.value;
  const filters: AdminPostFilters = { query, categorySlug, status, trashedOnly: isTrash };
  const hasFilters = Boolean(query || categorySlug || status);

  const [
    postsCount,
    trashedPostsCount,
    publishedPostsCount,
    pendingCommentsCount,
    subscribersCount,
  ] = await Promise.all([
    supabase.from("posts").select("id", { count: "exact", head: true })
      .or("status.neq.trashed,status.is.null"),
    supabase.from("posts").select("id", { count: "exact", head: true })
      .eq("status", "trashed"),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "published"),
    supabase
      .from("comments")
      .select("id", { count: "exact", head: true })
      .eq("is_approved", false),
    supabase.from("subscribers").select("id", { count: "exact", head: true }),
  ]);
  const totalPosts = postsCount.count ?? 0;
  const totalTrashed = trashedPostsCount.count ?? 0;
  const list = await getAdminPostPage({ page: currentPage, pageSize: POSTS_PER_PAGE, ...filters });
  const totalForView = list.total;
  const adminPosts = list.posts;
  const safeCurrentPage = list.page;
  const totalPages = Math.max(1, Math.ceil(totalForView / POSTS_PER_PAGE));
  const offset = (safeCurrentPage - 1) * POSTS_PER_PAGE;
  const pageStart = totalForView === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + adminPosts.length, totalForView);

  const stats = [
    {
      label: "Tổng bài viết",
      value: String(totalPosts),
      sub: "Không gồm bài trong thùng rác",
      type: "success",
    },
    {
      label: "Bài đã đăng",
      value: String(publishedPostsCount.count ?? 0),
      sub: "Tổng số bài viết đã được publish",
      type: "success",
    },
    {
      label: "Bình luận chờ duyệt",
      value: String(pendingCommentsCount.count ?? 0),
      sub: "Số bình luận chưa được duyệt",
      type: "warning",
    },
    {
      label: "Subscribers",
      value: String(subscribersCount.count ?? 0),
      sub: "Số người đăng ký nhận email thông báo",
      type: "success",
    },
  ];

  return (
    <div className="flex min-h-full w-full flex-col overflow-y-auto bg-cream lg:h-full lg:flex-row lg:overflow-hidden">
      <AutoRefresh intervalMs={30000} />
      <aside className="flex w-full shrink-0 flex-col bg-[#3e2829] px-4 py-4 text-[#b09090] lg:h-full lg:w-[240px] lg:overflow-hidden lg:px-0 lg:pt-10">
        <div className="mb-4 px-2 lg:mb-10 lg:px-8">
          <h1 className="truncate font-serif text-[20px] leading-tight lg:text-[22px]">
            <span className="text-[#d96e83] ">
              {user.user_metadata.full_name}
            </span>
          </h1>
        </div>

        <nav className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:px-4">
          <Link
            href="/dashboard"
            className="whitespace-nowrap rounded-lg bg-[#4d3637] px-4 py-2.5 text-sm font-medium text-white transition-colors"
          >
            Dashboard
          </Link>
          <Link
            href="/dashboard/write"
            className="whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[#4d3637] hover:text-white"
          >
            Viết bài
          </Link>
          <Link
            href="/dashboard/categories"
            className="whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[#4d3637] hover:text-white"
          >
            Danh mục
          </Link>
          <Link
            href="/dashboard/tags"
            className="whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[#4d3637] hover:text-white"
          >
            Tags
          </Link>
          <Link
            href="/posts"
            className="whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[#4d3637] hover:text-white"
          >
            Xem blog
          </Link>
        </nav>
      </aside>

      <main className="flex-1 p-4 sm:p-6 lg:h-full lg:overflow-y-auto lg:p-8">
        <header className="mb-6 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-serif text-2xl text-[#3a2520] sm:text-3xl">
            Quản trị hệ thống
          </h2>
          <Link
            href="/dashboard/write"
            className="inline-flex w-full justify-center rounded-full border border-sage-300 bg-sage-50 px-6 py-2.5 text-sm font-medium text-sage-500 transition-colors hover:bg-sage-100 hover:font-semibold sm:w-auto"
          >
            + Viết bài mới
          </Link>
        </header>

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#f0e6e0] bg-white p-5 shadow-sm transition-transform hover:-translate-y-1 sm:p-6"
            >
              <p className="mb-2 text-sm font-medium text-[#7a5a55]">
                {stat.label}
              </p>
              <div className="mb-2 font-serif text-4xl text-[#3a2520]">
                {stat.value}
              </div>
              <p
                className={`text-xs  ${
                  stat.type === "success" ? "text-[#6b9b84]" : "text-[#d96e83]"
                }`}
              >
                {stat.sub}
              </p>
            </div>
          ))}
        </div>

        <nav aria-label="Danh sách bài viết" className="mb-4 flex flex-wrap gap-2">
          <Link
            href="/dashboard"
            aria-current={!isTrash ? "page" : undefined}
            className={getViewClass(!isTrash)}
          >
            Bài viết ({totalPosts})
          </Link>
          <Link
            href="/dashboard?view=trash"
            aria-current={isTrash ? "page" : undefined}
            className={getViewClass(isTrash)}
          >
            Thùng rác ({totalTrashed})
          </Link>
        </nav>
        <form
          key={getDashboardPageHref(1, filters)}
          method="get"
          action="/dashboard"
          aria-label="Tìm kiếm và lọc bài viết"
          className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-[#f0e6e0] bg-white p-4"
        >
          {isTrash && <input type="hidden" name="view" value="trash" />}
          <label className="min-w-[200px] flex-1 text-xs font-medium text-[#7a5a55]">
            Tìm bài viết
            <input
              type="search"
              name="q"
              maxLength={150}
              defaultValue={query}
              placeholder="Tiêu đề, nội dung, danh mục, tags..."
              className="mt-1 block w-full rounded-xl border border-[#eadfda] bg-white px-3 py-2.5 text-sm text-[#3a2520] placeholder:text-[#a79791] focus-visible:outline-sage-500"
            />
          </label>
          <label className="flex-1 text-xs font-medium text-[#7a5a55] sm:flex-none">
            Danh mục
            <select name="category" defaultValue={categorySlug ?? ""} className="mt-1 block w-full rounded-xl border border-[#eadfda] bg-white px-3 py-2.5 text-sm text-[#3a2520]">
              <option value="">Tất cả danh mục</option>
              {categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
            </select>
          </label>
          {!isTrash && (
            <label className="flex-1 text-xs font-medium text-[#7a5a55] sm:flex-none">
              Trạng thái
              <select name="status" defaultValue={status ?? ""} className="mt-1 block w-full rounded-xl border border-[#eadfda] bg-white px-3 py-2.5 text-sm text-[#3a2520]">
                <option value="">Tất cả trạng thái</option>
                <option value="draft">Bản nháp</option>
                <option value="scheduled">Đã lên lịch</option>
                <option value="published">Đã đăng</option>
              </select>
            </label>
          )}
          <button type="submit" className="rounded-xl bg-[#64806f] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#486353]">
            Tìm kiếm
          </button>
          {hasFilters && <Link href={isTrash ? "/dashboard?view=trash" : "/dashboard"} className="px-2 py-2.5 text-sm font-medium text-[#9a6570] hover:underline">Xóa bộ lọc</Link>}
        </form>
        <div className="overflow-hidden rounded-[24px] border border-[#f0e6e0] bg-white shadow-sm">
          <div className="hidden grid-cols-[4fr_2fr_2fr_2fr] bg-[#fff5f6] px-6 py-4 lg:grid">
            <div className="text-base font-medium text-[#d96e83]">
              Tiêu đề bài viết
            </div>
            <div className="text-base font-medium text-[#d96e83]">Danh mục</div>
            <div className="text-base font-medium text-[#d96e83]">
              Trạng thái
            </div>
            <div className="pr-4 text-right text-base font-medium text-[#d96e83]">
              Hành động
            </div>
          </div>

          <div className="flex flex-col">
            {list.error ? (
              <p role="alert" className="border-t border-[#f0e6e0] px-6 py-10 text-center text-sm text-rose-700">
                Không thể tải bài viết. Vui lòng thử lại.
              </p>
            ) : adminPosts.length > 0 ? (
              adminPosts.map((post) => (
                <div
                  key={post.id}
                  className="grid gap-3 border-t border-[#f0e6e0] px-4 py-5 transition-colors hover:bg-[#fafafa] lg:grid-cols-[4fr_2fr_2fr_2fr] lg:items-center lg:px-6"
                >
                  <div className="min-w-0 pr-4 text-sm font-semibold text-text_primary lg:overflow-hidden lg:text-ellipsis lg:whitespace-nowrap lg:font-normal">
                    {post.title}
                  </div>
                  <div className="text-sm text-text_primary">
                    <span className="mr-2 text-xs font-semibold uppercase text-[#b09090] lg:hidden">
                      Danh mục:
                    </span>
                    {post.categoryLabel}
                  </div>
                  <div>
                    <span className="inline-flex flex-col rounded-full border border-[#d1e7dd] bg-[#f1f8f5] px-3 py-1 text-[11px] font-medium leading-4 text-[#6b9b84]">
                      <span>{getStatusLabel(post.status)}</span>
                      <span className="font-normal text-[#7c9283]">
                        {getStatusTimeLabel(post.status, post.publishTime)}
                      </span>
                    </span>
                  </div>

                  <PostActions
                    postId={post.id}
                    slug={post.slug}
                    canView={post.status === "published"}
                    isFeatured={post.isFeatured}
                    isTrashed={isTrash}
                    className="items-start lg:items-end"
                  />
                </div>
              ))
            ) : (
              <div className="border-t border-[#f0e6e0] px-6 py-10 text-center text-sm text-[#7a5a55]">
                {hasFilters ? "Không tìm thấy bài viết phù hợp." : isTrash ? "Thùng rác trống." : "Chưa có bài viết nào."}
              </div>
            )}
          </div>

          {totalForView > 0 && (
            <Pagination
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              getHref={(page) => getDashboardPageHref(page, filters)}
              summary={`Hiển thị ${pageStart}-${pageEnd} trong ${totalForView} bài viết`}
              className="border-t border-[#f0e6e0] bg-[#fdfcf8]"
            />
          )}
        </div>
      </main>
    </div>
  );
}

function getStatusLabel(status?: string) {
  if (status === "trashed") return "Trong thùng rác";
  if (status === "published") return "Đã đăng";
  if (status === "scheduled") return "Đã lên lịch";
  return "Bản nháp";
}

function getStatusTimeLabel(status?: string, publishTime?: string) {
  if (status === "trashed") return "Có thể khôi phục";
  if (!publishTime) return "Chưa có lịch đăng";
  if (status === "scheduled") return `Lên lịch: ${publishTime}`;
  if (status === "published") return `Đăng: ${publishTime}`;
  return "Chưa đăng";
}

function getDashboardPageHref(page: number, filters: AdminPostFilters) {
  const params = new URLSearchParams();
  if (filters.trashedOnly) params.set("view", "trash");
  if (filters.query) params.set("q", filters.query);
  if (filters.categorySlug) params.set("category", filters.categorySlug);
  if (filters.status) params.set("status", filters.status);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/dashboard?${params.toString()}` : "/dashboard";
}

function getViewClass(active: boolean) {
  return `rounded-full border px-4 py-2 text-sm font-medium transition-colors ${active
    ? "border-sage-300 bg-sage-100 text-[#486353]"
    : "border-[#f0e6e0] bg-white text-[#7a5a55] hover:bg-sage-50"}`;
}
