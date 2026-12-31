-- Optional article-specific SEO metadata. Existing rows keep their defaults.
alter table public.posts
  add column if not exists seo_title text,
  add column if not exists seo_description text;

notify pgrst, 'reload schema';
