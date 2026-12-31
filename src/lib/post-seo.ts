export const SEO_TITLE_MAX_LENGTH = 120;
export const SEO_DESCRIPTION_MAX_LENGTH = 320;
export const SEO_TITLE_SUGGESTED_LENGTH = 60;
export const SEO_DESCRIPTION_SUGGESTED_LENGTH = 160;

type SeoFields = {
  seoTitle?: string | null;
  seoDescription?: string | null;
};

function normalizeSeoField(value: string | null | undefined) {
  return value?.trim().replace(/\s+/g, " ") || null;
}

export function validateSeoFields(fields: { seoTitle?: unknown; seoDescription?: unknown }): string | null {
  const limits = [
    { value: fields.seoTitle, max: SEO_TITLE_MAX_LENGTH, label: "Tiêu đề SEO" },
    { value: fields.seoDescription, max: SEO_DESCRIPTION_MAX_LENGTH, label: "Mô tả SEO" },
  ];
  for (const { value, max, label } of limits) {
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") return `${label} phải là văn bản.`;
    if (value.length > max) return `${label} không được vượt quá ${max} ký tự.`;
  }
  return null;
}

export function getSeoColumnUpdates(fields: SeoFields) {
  // An omitted field preserves the existing database value; an empty string clears it.
  return {
    ...(fields.seoTitle !== undefined && { seo_title: normalizeSeoField(fields.seoTitle) }),
    ...(fields.seoDescription !== undefined && { seo_description: normalizeSeoField(fields.seoDescription) }),
  };
}

export function resolvePostSeo({ title, excerpt, seoTitle, seoDescription }: SeoFields & {
  title: string;
  excerpt: string;
}) {
  return {
    title: normalizeSeoField(seoTitle) ?? (title.trim() ? `${title.trim()} | Becoming Blooming` : "Becoming Blooming"),
    description: normalizeSeoField(seoDescription) ?? excerpt.trim(),
  };
}
