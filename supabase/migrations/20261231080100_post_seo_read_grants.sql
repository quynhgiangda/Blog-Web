-- New SEO columns require explicit SELECT grants in the hardened posts schema.
-- Row-level security still limits public access to published posts.
grant select (seo_title, seo_description)
on public.posts
to anon, authenticated;

notify pgrst, 'reload schema';
