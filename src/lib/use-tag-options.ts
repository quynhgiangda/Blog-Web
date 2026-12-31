"use client";

import { useEffect, useState } from "react";
import { TAGS_UPDATED_EVENT, type BlogTag } from "@/lib/tag-catalog";

export function useTagOptions(enabled: boolean) {
  const [options, setOptions] = useState<BlogTag[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let controller: AbortController | null = null;
    async function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch("/api/admin/tags", { cache: "no-store", signal: current.signal });
        const result = await response.json() as { tags?: BlogTag[] };
        if (!response.ok || !Array.isArray(result.tags)) throw new Error("Không thể tải tags.");
        if (!current.signal.aborted) { setOptions(result.tags); setError(false); }
      } catch {
        if (!current.signal.aborted) setError(true);
      }
    }
    void load();
    const onUpdate = () => { void load(); };
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener(TAGS_UPDATED_EVENT, onUpdate);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller?.abort();
      window.removeEventListener(TAGS_UPDATED_EVENT, onUpdate);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  return { options: enabled ? options : [], error: enabled && error };
}
