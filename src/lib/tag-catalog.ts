export const TAG_MAX_LENGTH = 80;
export const MAX_POST_TAGS = 12;
export const TAGS_UPDATED_EVENT = "becomingblooming:tags-updated";

export type BlogTag = { id: string; name: string; post_count: number };

export function normalizeTag(value: string) {
  return value.trim().toLowerCase();
}

export function validTagName(value: unknown): value is string {
  return typeof value === "string" && normalizeTag(value).length > 0 && normalizeTag(value).length <= TAG_MAX_LENGTH;
}

export function normalizePostTags(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(new Set(values.filter((value): value is string => typeof value === "string").map(normalizeTag).filter(Boolean))).slice(0, MAX_POST_TAGS);
}

export function suggestTags(catalog: BlogTag[], selected: string[], query: string) {
  const used = new Set(selected.map(normalizeTag));
  const search = normalizeTag(query);
  return catalog.filter((tag) => !used.has(normalizeTag(tag.name)) && normalizeTag(tag.name).includes(search)).slice(0, 8);
}
