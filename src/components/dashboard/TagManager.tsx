"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { normalizeTag, validTagName, TAG_MAX_LENGTH, TAGS_UPDATED_EVENT, type BlogTag } from "@/lib/tag-catalog";

export default function TagManager({ rows }: { rows: BlogTag[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<BlogTag | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const visible = rows.filter((row) => normalizeTag(row.name).includes(normalizeTag(query)));

  function resetForm() { setEditing(null); setName(""); }

  async function mutate(method: "POST" | "PATCH" | "DELETE", body: object, message: string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/tags", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? "Không thể lưu thay đổi.");
      setNotice({ message, error: false });
      resetForm();
      window.dispatchEvent(new Event(TAGS_UPDATED_EVENT));
      router.refresh();
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Không thể lưu thay đổi.", error: true });
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validTagName(name)) return;
    if (editing && normalizeTag(editing.name) !== normalizeTag(name) && editing.post_count > 0 &&
      !window.confirm(`Đổi tên “${editing.name}” trong tất cả ${editing.post_count} bài viết?`)) return;
    void mutate(editing ? "PATCH" : "POST", { id: editing?.id, name }, editing ? "Đã đổi tên tag." : "Đã tạo tag.");
  }

  function edit(row: BlogTag) {
    setEditing(row);
    setName(row.name);
    setNotice(null);
    document.getElementById("tag-name")?.focus();
  }

  function remove(row: BlogTag) {
    if (row.post_count !== 0 || !window.confirm(`Xóa tag “${row.name}”?`)) return;
    void mutate("DELETE", { id: row.id }, "Đã xóa tag.");
  }

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
      <section className="min-w-0 overflow-hidden rounded-[24px] border border-[#f0e6e0] bg-white shadow-sm">
        <div className="border-b border-[#f0e6e0] px-5 py-4">
          <h2 className="text-base font-semibold text-[#3a2520]">Tags ({rows.length})</h2>
          <label htmlFor="tag-search" className="sr-only">Tìm tag</label>
          <input id="tag-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tag..." className="mt-3 w-full rounded-xl border border-[#eadfda] px-3 py-2.5 text-sm text-[#3a2520]" />
        </div>
        {!visible.length && <p className="p-6 text-sm text-[#7a5a55]">{rows.length ? "Không tìm thấy tag phù hợp." : "Chưa có tags."}</p>}
        {visible.map((row) => (
          <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0e6e0] px-5 py-4 last:border-0">
            <div className="min-w-0 flex-1">
              <h3 className="break-words font-medium text-[#3a2520]">{row.name}</h3>
              <p className="mt-1 text-xs text-[#64806f]">{row.post_count} bài viết (gồm bản nháp và thùng rác)</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" disabled={busy} onClick={() => edit(row)} className="rounded-lg border border-sage-100 bg-sage-50 px-3 py-1.5 text-xs font-medium text-[#64806f] disabled:opacity-50">Sửa</button>
              <button type="button" disabled={busy || row.post_count !== 0} onClick={() => remove(row)} title={row.post_count ? "Chỉ xóa được tag chưa sử dụng" : "Xóa tag"} className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-40">Xóa</button>
            </div>
          </article>
        ))}
      </section>
      <form onSubmit={submit} className="self-start rounded-[24px] border border-[#f0e6e0] bg-white p-5 shadow-sm">
        <h2 className="font-serif text-xl text-[#3a2520]">{editing ? "Đổi tên tag" : "Thêm tag"}</h2>
        <label htmlFor="tag-name" className="mt-5 block text-sm font-medium text-[#7a5a55]">Tên tag</label>
        <input id="tag-name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} required maxLength={TAG_MAX_LENGTH} placeholder="VD: chăm sóc bản thân" className="mt-2 w-full rounded-xl border border-[#eadfda] px-3 py-2.5 text-sm text-[#3a2520]" />
        {editing && <p className="mt-3 text-xs leading-5 text-[#7a5a55]">Đổi tên sẽ cập nhật tất cả bài viết sử dụng tag này.</p>}
        {notice && <p role={notice.error ? "alert" : "status"} className={`mt-4 text-sm ${notice.error ? "text-rose-700" : "text-[#64806f]"}`}>{notice.message}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !validTagName(name)} className="rounded-full bg-[#64806f] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Đang xử lý..." : editing ? "Lưu thay đổi" : "Thêm tag"}</button>
          {editing && <button type="button" disabled={busy} onClick={resetForm} className="rounded-full border border-[#eadfda] px-4 py-2.5 text-sm text-[#7a5a55]">Hủy</button>}
        </div>
        <p className="mt-4 text-xs leading-5 text-[#7a5a55]">Tag luôn được lưu bằng chữ thường. Chỉ xóa được tag chưa sử dụng.</p>
      </form>
    </div>
  );
}
