BEGIN;
-- Keep category reads public, but allow changes only through admin RLS.
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT (id, name, slug, description, created_at) ON public.categories TO anon, authenticated;
GRANT INSERT (name, slug, description), UPDATE (name, description) ON public.categories TO authenticated;
GRANT DELETE ON public.categories TO authenticated;

DROP POLICY IF EXISTS "bb_admin_categories_insert" ON public.categories;
CREATE POLICY "bb_admin_categories_insert" ON public.categories FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND app_role = 'admin'));

DROP POLICY IF EXISTS "bb_admin_categories_update" ON public.categories;
CREATE POLICY "bb_admin_categories_update" ON public.categories FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND app_role = 'admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND app_role = 'admin'));

DROP POLICY IF EXISTS "bb_admin_categories_delete" ON public.categories;
CREATE POLICY "bb_admin_categories_delete" ON public.categories FOR DELETE TO authenticated
USING (slug <> 'life' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND app_role = 'admin'));

-- Prevent deletion of any category referenced by a post, including drafts and trash.
ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_category_id_fkey,
  ADD CONSTRAINT posts_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;

-- The historical seed used unaccented/English names while the UI used these labels.
-- Correct only those known seed values, preserving other custom names.
UPDATE public.categories SET name = 'Yoga & Sức khỏe' WHERE slug = 'yoga' AND name = 'Yoga & Suc khoe';
UPDATE public.categories SET name = 'Làm mẹ' WHERE slug = 'parenting' AND name = 'Parenting';
UPDATE public.categories SET name = 'Tài chính cá nhân' WHERE slug = 'finance' AND name = 'Tai chinh';
UPDATE public.categories SET name = 'Cuộc sống' WHERE slug = 'life' AND name = 'Cuoc song';
NOTIFY pgrst, 'reload schema';
COMMIT;
