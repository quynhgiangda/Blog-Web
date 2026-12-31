import { BLOG_CATEGORIES } from "@/constants/categories";

export type CategoryRecord = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string | null;
};

export type CategoryOption = { label: string; value: string };
export const CATEGORY_UPDATED_EVENT = "becomingblooming:categories-updated";
export const DEFAULT_CATEGORY_SLUG = "life";

export function isCategorySlug(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 100 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value !== "all";
}

export function makeCategorySlug(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/g, "");
}

export function sortCategoryRecords(rows: CategoryRecord[]) {
  const rank = (slug: string) => {
    const index = BLOG_CATEGORIES.findIndex((category) => category.slug === slug);
    return index < 0 ? BLOG_CATEGORIES.length : index;
  };
  return [...rows].sort((a, b) => rank(a.slug) - rank(b.slug)
    || (a.created_at ?? "").localeCompare(b.created_at ?? "")
    || a.name.localeCompare(b.name, "vi") || a.slug.localeCompare(b.slug));
}

export function toCategoryOptions(records: CategoryRecord[]): CategoryOption[] {
  return records.map(({ name, slug }) => ({ label: name, value: slug }));
}

export function validateCategoryInput(value: unknown) {
  if (!value || typeof value !== "object") return { error: "Dữ liệu không hợp lệ." } as const;
  const { name, description } = value as { name?: unknown; description?: unknown };
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
    return { error: "Tên danh mục phải có từ 1 đến 80 ký tự." } as const;
  }
  if (description != null && (typeof description !== "string" || description.trim().length > 300)) {
    return { error: "Mô tả danh mục không được vượt quá 300 ký tự." } as const;
  }
  return { name: name.trim(), description: typeof description === "string" ? description.trim() || null : null } as const;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
