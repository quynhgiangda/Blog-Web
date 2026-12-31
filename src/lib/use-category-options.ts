"use client";

import { useEffect, useState } from "react";
import { CATEGORY_UPDATED_EVENT, type CategoryOption } from "@/lib/category-catalog";

export function useCategoryOptions() {
  const [options, setOptions] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let controller: AbortController | null = null;
    async function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch("/api/categories", { cache: "no-store", signal: current.signal });
        const result = await response.json() as { categories?: CategoryOption[] };
        if (!response.ok || !Array.isArray(result.categories)) throw new Error("Không thể tải danh mục.");
        if (!current.signal.aborted) {
          setOptions(result.categories);
          setError(false);
          setLoading(false);
        }
      } catch {
        if (!current.signal.aborted) {
          setError(true);
          setLoading(false);
        }
      }
    }
    void load();
    const onUpdate = () => { void load(); };
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener(CATEGORY_UPDATED_EVENT, onUpdate);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller?.abort();
      window.removeEventListener(CATEGORY_UPDATED_EVENT, onUpdate);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return { options, loading, error };
}
