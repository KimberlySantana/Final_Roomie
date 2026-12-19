-- Private, household-scoped roommate profile photos.
-- Apply manually only after reviewing the migration and confirming that the
-- existing private.is_user_in_same_household(uuid) helper is present.

do $$
begin
  if exists (
    select 1
    from storage.buckets
    where id = 'roomie-profile-photos'
  ) then
    raise exception 'Storage bucket roomie-profile-photos already exists; inspect its settings and policies before applying this migration.';
  end if;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'roomie-profile-photos',
  'roomie-profile-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
);

create policy "Roommates can view active household profile photos"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'roomie-profile-photos'
  and case
    when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/avatar$'
      then (storage.foldername(name))[1] = (select auth.uid())::text
        or private.is_user_in_same_household(((storage.foldername(name))[1])::uuid)
    else false
  end
);

create policy "Users can upload their own profile photo"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'roomie-profile-photos'
  and name = (select auth.uid())::text || '/avatar'
);

create policy "Users can replace their own profile photo"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'roomie-profile-photos'
  and name = (select auth.uid())::text || '/avatar'
)
with check (
  bucket_id = 'roomie-profile-photos'
  and name = (select auth.uid())::text || '/avatar'
);

create policy "Users can delete their own profile photo"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'roomie-profile-photos'
  and name = (select auth.uid())::text || '/avatar'
);
