import { useEffect, useRef, useState } from "react";
import type { JSONContent } from "@tiptap/core";
import type { BlogCategorySlug } from "@/constants/categories";
import { isCategorySlug } from "@/lib/category-catalog";

export type DraftSnapshot = {
  title: string;
  excerpt: string;
  seoTitle?: string;
  seoDescription?: string;
  content: JSONContent;
  category: BlogCategorySlug;
  tags: string[];
  tagInput: string;
  publishMode: "draft" | "scheduled" | "published";
  scheduledAt: string;
  coverUrl: string | null;
  coverId: string | null;
  coverStatus: "pending" | "attached" | null;
  coverPath: string;
  coverName: string;
  uploadedIds: string[];
  toggles: Record<"comments" | "featured" | "emailSubscribers" | "showHomepage", boolean>;
};

export type StoredDraft = { version: 1; savedAt: number; data: DraftSnapshot };

export function draftKey(userId: string, editSlug: string | null) {
  return `becomingblooming:draft:v1:${userId}:${editSlug === null ? "new" : `edit:${encodeURIComponent(editSlug)}`}`;
}

// Browser object URLs disappear after reload. Keep the text and completed uploads only.
export function recoverableContent(doc: JSONContent): JSONContent {
  function clean(node: JSONContent): JSONContent | null {
    if (node.type === "image") {
      const src = node.attrs?.src;
      if (typeof src !== "string" || /^(blob:|data:)/i.test(src) || node.attrs?.tempId) {
        return null;
      }
    }
    return node.content
      ? { ...node, content: node.content.map(clean).filter((child): child is JSONContent => child !== null) }
      : node;
  }
  const result = clean(doc) ?? { type: "doc" };
  return result.content?.length ? result : { type: "doc", content: [{ type: "paragraph" }] };
}

export function parseStoredDraft(raw: string): StoredDraft | null {
  try {
    const value = JSON.parse(raw) as StoredDraft;
    const data = value?.data;
    if (
      value?.version !== 1 || !Number.isFinite(value.savedAt) ||
      !data || typeof data.title !== "string" || typeof data.excerpt !== "string" ||
      data.content?.type !== "doc" || !Array.isArray(data.content.content) ||
      !isCategorySlug(data.category) ||
      !Array.isArray(data.tags) || !data.tags.every((tag) => typeof tag === "string") ||
      !Array.isArray(data.uploadedIds) || !data.uploadedIds.every((id) => typeof id === "string") ||
      !["draft", "scheduled", "published"].includes(data.publishMode) ||
      !data.toggles || !["comments", "featured", "emailSubscribers", "showHomepage"].every(
        (key) => typeof data.toggles[key as keyof DraftSnapshot["toggles"]] === "boolean",
      ) ||
      typeof data.tagInput !== "string" || typeof data.scheduledAt !== "string" ||
      typeof data.coverPath !== "string" || typeof data.coverName !== "string" ||
      !(data.coverUrl === null || typeof data.coverUrl === "string") ||
      !(data.coverId === null || typeof data.coverId === "string") ||
      ![null, "pending", "attached"].includes(data.coverStatus)
    ) return null;
    // Older browser recovery copies do not yet contain the SEO fields.
    return { ...value, data: {
      ...data,
      seoTitle: typeof data.seoTitle === "string" ? data.seoTitle : undefined,
      seoDescription: typeof data.seoDescription === "string" ? data.seoDescription : undefined,
      content: recoverableContent(data.content),
    } };
  } catch {
    return null;
  }
}

type Session = { key: string; raw: string | null; lastPayload: string; paused: boolean };
type RecoveryState = {
  key: string;
  backup: StoredDraft | null;
  savedAt: number | null;
  error: string | null;
};

export function useDraftRecovery(key: string | null, snapshot: DraftSnapshot, enabled: boolean) {
  const payload = JSON.stringify(snapshot);
  const session = useRef<Session | null>(null);
  const [state, setState] = useState<RecoveryState | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!key || session.current?.key === key) return;
    const timer = window.setTimeout(() => {
      if (session.current?.key === key) return;
      let raw: string | null = null;
      let backup: StoredDraft | null = null;
      let error: string | null = null;
      try {
        raw = window.localStorage.getItem(key);
        backup = raw ? parseStoredDraft(raw) : null;
        if (raw && !backup) error = "Không thể đọc bản tự lưu cũ. Hãy lưu nháp thường xuyên.";
      } catch {
        error = "Trình duyệt không cho phép tự lưu. Hãy dùng Lưu nháp.";
      }
      session.current = { key, raw, lastPayload: payload, paused: Boolean(backup) };
      setState({ key, backup, savedAt: backup?.savedAt ?? null, error });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key, payload, generation]);

  const current = state?.key === key ? state : null;
  const backup = current?.backup ?? null;
  const ready = Boolean(current);

  useEffect(() => {
    if (!key || !ready || backup || !enabled) return;
    function save() {
      const active = session.current;
      if (!active || active.key !== key || active.paused || active.lastPayload === payload) return;
      try {
        if (window.localStorage.getItem(active.key) !== active.raw) {
          setState((old) => old?.key === key ? { ...old, error: "Bản tự lưu đã thay đổi ở tab khác. Hãy lưu nháp hoặc tải lại trang." } : old);
          return;
        }
        const savedAt = Date.now();
        const raw = JSON.stringify({ version: 1, savedAt, data: JSON.parse(payload) });
        window.localStorage.setItem(active.key, raw);
        active.raw = raw;
        active.lastPayload = payload;
        setState({ key: active.key, backup: null, savedAt, error: null });
      } catch {
        setState((old) => old?.key === key ? { ...old, error: "Không thể tự lưu trên trình duyệt. Hãy dùng Lưu nháp." } : old);
      }
    }
    const timer = window.setTimeout(save, 350);
    const flush = () => { if (document.visibilityState === "hidden") save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [key, ready, backup, enabled, payload]);

  function accept() {
    const active = session.current;
    if (!active || active.key !== key || !backup) return;
    active.paused = false;
    active.lastPayload = JSON.stringify(backup.data);
    setState({ key: active.key, backup: null, savedAt: backup.savedAt, error: null });
  }

  function discard() {
    const active = session.current;
    if (!active || active.key !== key) return;
    try {
      if (window.localStorage.getItem(active.key) !== active.raw) {
        setState((old) => old ? { ...old, error: "Bản tự lưu đã thay đổi ở tab khác. Hãy tải lại trang." } : old);
        return;
      }
      window.localStorage.removeItem(active.key);
      active.raw = null;
      active.lastPayload = payload;
      active.paused = false;
      setState({ key: active.key, backup: null, savedAt: null, error: null });
    } catch {
      // Disabling browser storage must not prevent editing a post.
      active.paused = true;
      setState({ key: active.key, backup: null, savedAt: null, error: "Không thể xóa bản tự lưu. Hãy dùng Lưu nháp." });
    }
  }

  function clearAfterSave() {
    const active = session.current;
    if (active?.key === key && active) {
      active.paused = true;
      try {
        if (window.localStorage.getItem(active.key) === active.raw) {
          window.localStorage.removeItem(active.key);
        }
      } catch {
        // A successful database save must not be reported as failed due to local storage.
      }
    }
    session.current = null;
    setState(null);
    setGeneration((value) => value + 1);
  }

  return { ready, backup, savedAt: current?.savedAt ?? null, error: current?.error ?? null, accept, discard, clearAfterSave };
}
