export type ImageAlignment = "left" | "center" | "right";

export function normalizeImageAlignment(value: unknown): ImageAlignment {
  return value === "left" || value === "right" ? value : "center";
}
