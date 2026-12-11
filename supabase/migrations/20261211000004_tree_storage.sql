-- Shadow Tree: private storage for skill videos and workout photos (decision D17).
-- Each member reads and writes only their own folder ("<user id>/..."). Reviewers
-- read a video only while it's routed to them (or as a coach). Skipped where
-- Supabase Storage isn't present (the PGlite test database).
do $outer$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present, skipping Tree buckets';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('tree-videos', 'tree-videos', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm']),
         ('tree-photos', 'tree-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute $p$create policy "tree: own files in" on storage.objects for insert to authenticated
    with check (bucket_id in ('tree-videos', 'tree-photos') and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  execute $p$create policy "tree: own files read" on storage.objects for select to authenticated
    using (bucket_id in ('tree-videos', 'tree-photos') and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  execute $p$create policy "tree: own files delete" on storage.objects for delete to authenticated
    using (bucket_id in ('tree-videos', 'tree-photos') and (storage.foldername(name))[1] = (select auth.uid())::text)$p$;
  execute $p$create policy "tree: reviewers read routed videos" on storage.objects for select to authenticated
    using (bucket_id = 'tree-videos' and exists (
      select 1 from tree.skill_attempts a
       where a.video_path = storage.objects.name
         and (exists (select 1 from tree.review_assignments ra where ra.attempt_id = a.id and ra.reviewer_id = (select auth.uid()))
              or tree.is_coach((select auth.uid())))))$p$;
end
$outer$;
