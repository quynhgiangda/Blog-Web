import { NextResponse } from "next/server";
import { getCategoryCatalog } from "@/services/category.service";
import { toCategoryOptions } from "@/lib/category-catalog";

export async function GET() {
  const result = await getCategoryCatalog();
  if (result.error) return NextResponse.json({ error: "Không thể tải danh mục." }, { status: 500 });
  return NextResponse.json({ categories: toCategoryOptions(result.records) }, { headers: { "Cache-Control": "no-store" } });
}
