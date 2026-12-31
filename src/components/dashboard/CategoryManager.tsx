"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CATEGORY_UPDATED_EVENT, DEFAULT_CATEGORY_SLUG, makeCategorySlug, type CategoryRecord } from "@/lib/category-catalog";

type Row = CategoryRecord & { postCount: number | null };

export default function CategoryManager({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Row | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  function resetForm() {
    setEditing(null);
    setName("");
    setDescription("");
  }

  async function mutate(method: "POST" | "PATCH" | "DELETE", body: object, message: string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/categories", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? "Không thể lưu thay đổi.");
      setNotice({ message, error: false });
      resetForm();
      window.dispatchEvent(new Event(CATEGORY_UPDATED_EVENT));
      router.refresh();
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Không thể lưu thay đổi.", error: true });
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate(editing ? "PATCH" : "POST", { id: editing?.id, name, description },
      editing ? "Đã cập nhật danh mục." : "Đã tạo danh mục.");
  }

  function edit(row: Row) {
    setEditing(row);
    setName(row.name);
    setDescription(row.description ?? "");
    setNotice(null);
    document.getElementById("category-name")?.focus();
  }

  function remove(row: Row) {
    if (row.postCount !== 0 || row.slug === DEFAULT_CATEGORY_SLUG) return;
    if (window.confirm(`Xóa danh mục “${row.name}”? Không có bài viết nào trong danh mục này.`)) {
      void mutate("DELETE", { id: row.id }, "Đã xóa danh mục.");
    }
  }

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
      <section className="min-w-0 overflow-hidden rounded-[24px] border border-[#f0e6e0] bg-white shadow-sm">
        <h2 className="border-b border-[#f0e6e0] px-5 py-4 text-base font-semibold text-[#3a2520]">Danh mục ({rows.length})</h2>
        {rows.length === 0 && <p className="p-6 text-sm text-[#7a5a55]">Chưa có danh mục.</p>}
        {rows.map((row) => (
          <article key={row.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f0e6e0] px-5 py-5 last:border-0">
            <div className="min-w-0 flex-1">
              <h3 className="break-words font-medium text-[#3a2520]">{row.name}</h3>
              <p className="mt-1 break-all text-xs text-[#7a5a55]">/category/{row.slug}</p>
              {row.description && <p className="mt-1 break-words text-sm text-[#7a5a55]">{row.description}</p>}
              <p className="mt-2 text-xs text-[#64806f]">{row.postCount === null ? "Không thể đếm bài viết" : `${row.postCount} bài viết (gồm bản nháp và thùng rác)`}{row.slug === DEFAULT_CATEGORY_SLUG ? " · Danh mục mặc định" : ""}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" disabled={busy} onClick={() => edit(row)} className="rounded-lg border border-sage-100 bg-sage-50 px-3 py-1.5 text-xs font-medium text-[#64806f] disabled:opacity-50">Sửa</button>
              <button type="button" disabled={busy || row.postCount !== 0 || row.slug === DEFAULT_CATEGORY_SLUG}
                title={row.slug === DEFAULT_CATEGORY_SLUG ? "Không thể xóa danh mục mặc định" : row.postCount !== 0 ? "Chỉ xóa được danh mục trống" : "Xóa danh mục"}
                onClick={() => remove(row)} className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-40">Xóa</button>
            </div>
          </article>
        ))}
      </section>
      <form onSubmit={submit} className="self-start rounded-[24px] border border-[#f0e6e0] bg-white p-5 shadow-sm">
        <h2 className="font-serif text-xl text-[#3a2520]">{editing ? "Sửa danh mục" : "Thêm danh mục"}</h2>
        <label htmlFor="category-name" className="mt-5 block text-sm font-medium text-[#7a5a55]">Tên danh mục</label>
        <input id="category-name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} required maxLength={80}
          placeholder="VD: Phát triển bản thân" className="mt-2 w-full rounded-xl border border-[#eadfda] px-3 py-2.5 text-sm text-[#3a2520]" />
        <label htmlFor="category-description" className="mt-4 block text-sm font-medium text-[#7a5a55]">Mô tả (không bắt buộc)</label>
        <textarea id="category-description" value={description} onChange={(event) => setDescription(event.target.value)} disabled={busy} maxLength={300} rows={3}
          className="mt-2 w-full rounded-xl border border-[#eadfda] px-3 py-2.5 text-sm text-[#3a2520]" />
        <p className="mt-2 break-all text-xs text-[#7a5a55]">Đường dẫn: /category/{editing?.slug ?? (makeCategorySlug(name) || "…")}{editing && " (giữ nguyên)"}</p>
        {notice && <p role={notice.error ? "alert" : "status"} className={`mt-4 text-sm ${notice.error ? "text-rose-700" : "text-[#64806f]"}`}>{notice.message}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !name.trim()} className="rounded-full bg-[#64806f] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Đang xử lý..." : editing ? "Lưu thay đổi" : "Thêm danh mục"}
          </button>
          {editing && <button type="button" disabled={busy} onClick={resetForm} className="rounded-full border border-[#eadfda] px-4 py-2.5 text-sm text-[#7a5a55]">Hủy</button>}
        </div>
        <p className="mt-4 text-xs leading-5 text-[#7a5a55]">Chỉ xóa danh mục trống. Danh mục mặc định được giữ để bảo vệ bài viết.</p>
      </form>
    </div>
  );
}
