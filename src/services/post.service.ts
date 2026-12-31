import { BLOG_CATEGORIES, getBlogCategoryLabel } from "@/constants/categories";
import { createClient } from "@/lib/supabase/server";

type PostStatus = "draft" | "scheduled" | "published" | "trashed";

export type PostCategory = "Yoga" | "Tài chính" | "Parenting" | "Cuộc sống";

export type BlogPostSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: PostCategory;
  categoryLabel: string;
  categorySlug: string;
  date: string;
  publishTime: string;
  tags: string[];
  readTime: string;
  commentCount: number;
  allowComments: boolean;
  isFeatured: boolean;
  featuredAt: string | null;
  thumbnailUrl: string | null;
  status?: PostStatus;
};

export type BlogPostDetail = BlogPostSummary & {
  content: string;
  contentJson: unknown;
  seoTitle: string | null;
  seoDescription: string | null;
  paragraphs: string[];
  sections: Array<{
    heading: string;
    body: string;
  }>;
};

type CategoryRow = {
  name: string | null;
  slug: string | null;
};

type PostRow = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  content: string | null;
  content_json?: unknown;
  seo_title?: string | null;
  seo_description?: string | null;
  thumbnail_url?: string | null;
  published_at: string | null;
  created_at: string | null;
  tags?: string[] | null;
  allow_comments?: boolean | null;
  is_featured?: boolean | null;
  featured_at?: string | null;
  status?: string | null;
  categories: CategoryRow | CategoryRow[] | null;
};

export async function getPublishedPosts(options?: {
  limit?: number;
  categorySlug?: string;
  orderBy?: "published_at" | "created_at";
  query?: string;
  prioritizeFeatured?: boolean;
}) {
  const supabase = createClient();
  const selectClause =
    "id,title,slug,summary,content,thumbnail_url,published_at,created_at,tags,allow_comments,is_featured,featured_at,categories!inner(name,slug)";
  const normalizedQuery = normalizeSearchQuery(options?.query);
  const orderBy = options?.orderBy ?? "published_at";
  const shouldPrioritizeFeatured = options?.prioritizeFeatured ?? true;

  let query = supabase
    .from("posts")
    .select(selectClause)
    .eq("status", "published")
    .lte("published_at", new Date().toISOString());

  if (shouldPrioritizeFeatured) {
    query = query
      .order("is_featured", { ascending: false })
      .order("featured_at", { ascending: false, nullsFirst: false });
  }

  query = query.order(orderBy, { ascending: false });

  if (options?.categorySlug) {
    query = query.eq("categories.slug", options.categorySlug);
  }

  if (options?.limit && !normalizedQuery) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;

  if (error) {
    console.error("[posts.list]", error);
    return [];
  }

  const rows = ((data ?? []) as PostRow[]).filter((post) =>
    matchesPostSearch(post, normalizedQuery),
  );
  const limitedRows = options?.limit ? rows.slice(0, options.limit) : rows;

  return attachCommentCounts(limitedRows);
}

export async function getLatestPostsByCategorySlugs(categorySlugs: string[]) {
  const postsByCategory = await Promise.all(
    categorySlugs.map((categorySlug) =>
      getPublishedPosts({
        categorySlug,
        limit: 1,
        prioritizeFeatured: false,
      }),
    ),
  );

  return postsByCategory.flatMap((posts) => posts);
}

export async function getPostBySlug(slug: string) {
  const supabase = createClient();
  const now = new Date().toISOString();
  const columns = "id,title,slug,summary,content,content_json,thumbnail_url,published_at,created_at,tags,allow_comments,is_featured,featured_at,categories(name,slug)";
  function fetchPost(select: string) {
    return supabase
      .from("posts")
      .select(select)
      .eq("slug", slug)
      .eq("status", "published")
      .lte("published_at", now)
      .maybeSingle();
  }
  let { data, error } = await fetchPost(`${columns},seo_title,seo_description`);
  // Preserve existing public articles if the additive SEO migration has not run yet.
  if (error?.code === "42703" || error?.code === "PGRST204") {
    ({ data, error } = await fetchPost(columns));
  }

  if (error) {
    console.error("[posts.detail]", error);
    return null;
  }

  if (!data) {
    return null;
  }

  const [post] = await attachCommentCounts([data as unknown as PostRow]);
  return toPostDetail(data as unknown as PostRow, post.commentCount);
}

export async function getRelatedPosts(post: BlogPostSummary, limit = 3) {
  const posts = await getPublishedPosts({
    categorySlug: post.categorySlug,
    limit: limit + 1,
  });

  return posts.filter((item) => item.id !== post.id).slice(0, limit);
}

export async function getCategoryOptions() {
  return BLOG_CATEGORIES.map((category) => ({
    label: category.label,
    value: category.slug,
  }));
}

export type AdminPostFilters = {
  query?: string;
  categorySlug?: string;
  status?: "draft" | "scheduled" | "published";
  trashedOnly?: boolean;
};

export async function getAdminPostPage({
  page,
  pageSize,
  query: search,
  categorySlug,
  status,
  trashedOnly,
}: AdminPostFilters & { page: number; pageSize: number }) {
  const supabase = createClient();
  const normalizedQuery = normalizeSearchQuery(search);
  const categorySelect = categorySlug ? "categories!inner(name,slug)" : "categories(name,slug)";
  const selectClause = `id,title,slug,summary,content,thumbnail_url,published_at,created_at,status,tags,allow_comments,is_featured,featured_at,${categorySelect}`;

  function filteredQuery(head = false) {
    let result = supabase
      .from("posts")
      .select(selectClause, { count: "exact", head })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (trashedOnly) {
      result = result.eq("status", "trashed");
    } else if (status === "draft") {
      result = result.or("status.eq.draft,status.is.null");
    } else if (status) {
      result = result.eq("status", status);
    } else {
      result = result.or("status.neq.trashed,status.is.null");
    }

    if (categorySlug) result = result.eq("categories.slug", categorySlug);
    return result;
  }

  const failed = { posts: [] as BlogPostSummary[], total: 0, page: 1, error: true };
  if (normalizedQuery) {
    // Search in batches so that Supabase's row limit cannot silently hide matches.
    // Vietnamese accent-insensitive matching lives on the server, not in the URL.
    const batchSize = 100;
    const matches: PostRow[] = [];
    let offset = 0;
    while (true) {
      const { data, error, count } = await filteredQuery().range(offset, offset + batchSize - 1);
      if (error) {
        console.error("[posts.adminSearch]", error);
        return failed;
      }
      const rows = (data ?? []) as unknown as PostRow[];
      for (const row of rows) {
        if (matchesPostSearch(row, normalizedQuery)) matches.push(row);
      }
      if (!rows.length || (count !== null && offset + rows.length >= count)) break;
      if (count === null && rows.length < batchSize) break;
      offset += rows.length;
    }
    const safePage = Math.min(page, Math.max(1, Math.ceil(matches.length / pageSize)));
    const offsetForPage = (safePage - 1) * pageSize;
    return {
      posts: await attachCommentCounts(matches.slice(offsetForPage, offsetForPage + pageSize)),
      total: matches.length,
      page: safePage,
      error: false,
    };
  }

  const { count, error: countError } = await filteredQuery(true);
  if (countError) {
    console.error("[posts.adminCount]", countError);
    return failed;
  }
  const total = count ?? 0;
  const safePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  if (total === 0) return { posts: [], total, page: safePage, error: false };

  const offset = (safePage - 1) * pageSize;
  const { data, error } = await filteredQuery().range(offset, offset + pageSize - 1);
  if (error) {
    console.error("[posts.adminList]", error);
    return failed;
  }

  return {
    posts: await attachCommentCounts((data ?? []) as unknown as PostRow[]),
    total,
    page: safePage,
    error: false,
  };
}

async function attachCommentCounts(rows: PostRow[]) {
  if (rows.length === 0) {
    return [];
  }

  const supabase = createClient();
  const postIds = rows.map((post) => post.id);
  const { data, error } = await supabase
    .from("comments")
    .select("post_id")
    .eq("is_approved", true)
    .in("post_id", postIds);

  if (error) {
    console.error("[posts.commentCounts]", error);
  }

  const counts = new Map<string, number>();
  for (const comment of data ?? []) {
    const postId = comment.post_id as string;
    counts.set(postId, (counts.get(postId) ?? 0) + 1);
  }

  return rows.map((post) => toPostSummary(post, counts.get(post.id) ?? 0));
}

function toPostSummary(post: PostRow, commentCount: number): BlogPostSummary {
  const category = getSingleCategory(post.categories);
  const categorySlug = category?.slug ?? "life";
  const content = post.content ?? "";
  const effectiveStatus = getEffectiveStatus(post.status);

  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.summary ?? getExcerpt(content),
    category: getPostCategory(categorySlug),
    categoryLabel: getCategoryLabel(categorySlug, category?.name),
    categorySlug,
    date: formatDate(post.published_at ?? post.created_at),
    publishTime: formatDateTime(post.published_at),
    tags: post.tags ?? [],
    readTime: getReadTime(content),
    commentCount,
    allowComments: post.allow_comments ?? true,
    isFeatured: post.is_featured ?? false,
    featuredAt: post.featured_at ?? null,
    thumbnailUrl: post.thumbnail_url ?? null,
    status: effectiveStatus,
  };
}

function toPostDetail(post: PostRow, commentCount: number): BlogPostDetail {
  const summary = toPostSummary(post, commentCount);
  const content = post.content ?? "";

  return {
    ...summary,
    content,
    contentJson: post.content_json ?? null,
    seoTitle: post.seo_title ?? null,
    seoDescription: post.seo_description ?? null,
    paragraphs: getIntroParagraphs(content),
    sections: getSections(content),
  };
}

function getSingleCategory(category: CategoryRow | CategoryRow[] | null) {
  return Array.isArray(category) ? category[0] : category;
}

function getPostCategory(slug: string): PostCategory {
  if (slug === "yoga") return "Yoga";
  if (slug === "finance") return "Tài chính";
  if (slug === "parenting") return "Parenting";
  return "Cuộc sống";
}

function getCategoryLabel(slug: string | null, fallback?: string | null) {
  return getBlogCategoryLabel(slug, fallback);
}

function formatDate(value: string | null) {
  if (!value) return "";

  return new Intl.DateTimeFormat("vi-VN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function formatDateTime(value: string | null) {
  if (!value) return "";

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function getEffectiveStatus(status: string | null | undefined): PostStatus {
  if (status === "trashed") return "trashed";
  if (status === "scheduled") return "scheduled";
  if (status === "published") return "published";
  return "draft";
}

function getReadTime(content: string) {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 220));
  return `${minutes} phút đọc`;
}

function getExcerpt(content: string) {
  const firstParagraph = content
    .split(/\n{2,}/)
    .find((line) => line.trim() && !line.trim().startsWith("##"));

  if (!firstParagraph) return "";
  return firstParagraph.trim().slice(0, 180);
}

function normalizeSearchQuery(value: string | undefined) {
  const trimmed = normalizeSearchText(value ?? "").trim();
  return trimmed || undefined;
}

function matchesPostSearch(post: PostRow, query: string | undefined) {
  if (!query) return true;

  const category = getSingleCategory(post.categories);
  const searchableText = [
    post.title,
    post.summary,
    post.content,
    category?.name,
    category?.slug,
    category?.slug ? getCategoryLabel(category.slug, category.name) : undefined,
    ...(post.tags ?? []),
  ]
    .filter(Boolean)
    .join(" ");

  return normalizeSearchText(searchableText).includes(query);
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function getIntroParagraphs(content: string) {
  const firstHeadingIndex = content.indexOf("\n## ");
  const intro =
    firstHeadingIndex >= 0 ? content.slice(0, firstHeadingIndex) : content;

  return intro
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function getSections(content: string) {
  return content
    .split(/\n## /)
    .slice(1)
    .map((section) => {
      const [heading = "", ...body] = section.split(/\n+/);
      return {
        heading: heading.replace(/^##\s*/, "").trim(),
        body: body.join("\n").trim(),
      };
    })
    .filter((section) => section.heading || section.body);
}
