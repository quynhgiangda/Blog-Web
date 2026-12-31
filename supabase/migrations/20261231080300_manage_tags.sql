BEGIN;

-- Keep the existing posts.tags text[] column and import its existing names.
-- The private catalog keeps available tags even when they have no articles.
CREATE TABLE IF NOT EXISTS public.bb_blog_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (name <> '' AND name = lower(btrim(name))),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.bb_blog_tag_aliases (
  name text PRIMARY KEY CHECK (name <> '' AND name = lower(btrim(name))),
  tag_id uuid NOT NULL REFERENCES public.bb_blog_tags(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS bb_blog_tag_aliases_tag_id_idx ON public.bb_blog_tag_aliases(tag_id);
ALTER TABLE public.bb_blog_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_blog_tag_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bb_blog_tags, public.bb_blog_tag_aliases FROM PUBLIC, anon, authenticated;

-- Block concurrent article changes during import and installation of the trigger.
LOCK TABLE public.posts IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO public.bb_blog_tags(name)
SELECT DISTINCT lower(btrim(u.value))
FROM public.posts p CROSS JOIN LATERAL unnest(p.tags) AS u(value)
WHERE lower(btrim(u.value)) <> ''
  AND NOT EXISTS (SELECT 1 FROM public.bb_blog_tag_aliases a WHERE a.name = lower(btrim(u.value)))
ON CONFLICT (name) DO NOTHING;
INSERT INTO public.bb_blog_tag_aliases(name, tag_id)
SELECT t.name, t.id FROM public.bb_blog_tags t
ON CONFLICT (name) DO NOTHING;

-- Register new editor tags atomically with the article save. Old names after a
-- rename resolve to their current name, including when an older draft is saved.
CREATE OR REPLACE FUNCTION public.bb_sync_post_tags()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text;
  v_id uuid;
BEGIN
  IF NEW.tags IS NULL THEN RETURN NEW; END IF;
  -- Consistent order prevents competing multi-tag writes from locking names
  -- in opposite orders. The original order of tags is restored below.
  FOR v_name IN
    SELECT DISTINCT lower(btrim(u.value)) AS normalized
    FROM unnest(NEW.tags) AS u(value)
    WHERE lower(btrim(u.value)) <> ''
    ORDER BY normalized
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.bb_blog_tag_aliases a WHERE a.name = v_name) THEN
      IF char_length(v_name) > 80 THEN
        RAISE EXCEPTION 'Tag name exceeds 80 characters' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.bb_blog_tags(name) VALUES (v_name)
      ON CONFLICT (name) DO NOTHING;
      SELECT t.id INTO v_id FROM public.bb_blog_tags t WHERE t.name = v_name;
      INSERT INTO public.bb_blog_tag_aliases(name, tag_id) VALUES (v_name, v_id)
      ON CONFLICT (name) DO NOTHING;
    END IF;
  END LOOP;
  NEW.tags := ARRAY(
    SELECT t.name
    FROM unnest(NEW.tags) WITH ORDINALITY AS u(value, position)
    JOIN public.bb_blog_tag_aliases a ON a.name = lower(btrim(u.value))
    JOIN public.bb_blog_tags t ON t.id = a.tag_id
    GROUP BY t.name ORDER BY min(u.position)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bb_sync_post_tags() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bb_sync_post_tags ON public.posts;
CREATE TRIGGER bb_sync_post_tags
BEFORE INSERT OR UPDATE OF tags ON public.posts
FOR EACH ROW EXECUTE FUNCTION public.bb_sync_post_tags();

-- Only an authenticated administrator may see tags and counts across drafts,
-- published/scheduled articles, and trash. No direct client table access.
CREATE OR REPLACE FUNCTION public.bb_list_blog_tags()
RETURNS TABLE(id uuid, name text, post_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.app_role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.id, t.name, coalesce(c.post_count, 0::bigint)
  FROM public.bb_blog_tags t
  LEFT JOIN (
    SELECT a.tag_id, count(DISTINCT p.id) AS post_count
    FROM public.posts p CROSS JOIN LATERAL unnest(p.tags) AS u(value)
    JOIN public.bb_blog_tag_aliases a ON a.name = lower(btrim(u.value))
    GROUP BY a.tag_id
  ) c ON c.tag_id = t.id
  ORDER BY t.name, t.id;
END;
$$;
REVOKE ALL ON FUNCTION public.bb_list_blog_tags() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bb_list_blog_tags() TO authenticated;

-- Management changes are serialized with article writes. Rename updates all
-- references in the same transaction; deleting never removes article tags.
CREATE OR REPLACE FUNCTION public.bb_manage_blog_tag(p_action text, p_id uuid, p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := lower(btrim(p_name));
  v_id uuid;
  v_owner uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.app_role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('create', 'rename', 'delete') THEN
    RETURN jsonb_build_object('code', 'invalid');
  END IF;
  IF p_action <> 'delete' AND (v_name IS NULL OR v_name = '' OR char_length(v_name) > 80) THEN
    RETURN jsonb_build_object('code', 'invalid');
  END IF;

  LOCK TABLE public.posts IN SHARE ROW EXCLUSIVE MODE;

  IF p_action = 'create' THEN
    IF EXISTS (SELECT 1 FROM public.bb_blog_tag_aliases a WHERE a.name = v_name) THEN
      RETURN jsonb_build_object('code', 'duplicate');
    END IF;
    INSERT INTO public.bb_blog_tags(name) VALUES (v_name) RETURNING id INTO v_id;
    INSERT INTO public.bb_blog_tag_aliases(name, tag_id) VALUES (v_name, v_id);
  ELSE
    SELECT t.id INTO v_id FROM public.bb_blog_tags t WHERE t.id = p_id;
    IF v_id IS NULL THEN RETURN jsonb_build_object('code', 'missing'); END IF;
    IF p_action = 'rename' THEN
      SELECT a.tag_id INTO v_owner FROM public.bb_blog_tag_aliases a WHERE a.name = v_name;
      IF v_owner IS NOT NULL AND v_owner <> v_id THEN
        RETURN jsonb_build_object('code', 'duplicate');
      END IF;
      INSERT INTO public.bb_blog_tag_aliases(name, tag_id) VALUES (v_name, v_id)
      ON CONFLICT (name) DO NOTHING;
      UPDATE public.bb_blog_tags SET name = v_name WHERE id = v_id;
      -- The trigger maps old aliases to the new canonical name and deduplicates.
      UPDATE public.posts p SET tags = p.tags
      WHERE EXISTS (
        SELECT 1 FROM unnest(p.tags) AS u(value)
        JOIN public.bb_blog_tag_aliases a ON a.name = lower(btrim(u.value))
        WHERE a.tag_id = v_id
      );
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.posts p CROSS JOIN LATERAL unnest(p.tags) AS u(value)
        JOIN public.bb_blog_tag_aliases a ON a.name = lower(btrim(u.value))
        WHERE a.tag_id = v_id
      ) THEN RETURN jsonb_build_object('code', 'in_use'); END IF;
      DELETE FROM public.bb_blog_tags WHERE id = v_id;
    END IF;
  END IF;
  RETURN jsonb_build_object('code', 'ok', 'id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.bb_manage_blog_tag(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bb_manage_blog_tag(text, uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
