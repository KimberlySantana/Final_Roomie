-- Run only on a disposable, unlinked database with all migrations applied.
-- Storage metadata and identity fixtures are rolled back.
begin;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'roomie-profile-photos' and not public
      and file_size_limit = 5242880
      and cardinality(allowed_mime_types) = 3
      and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']::text[]
  ) then
    raise exception 'Private profile photo bucket settings are incorrect';
  end if;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('b1000000-0000-4000-8000-000000000001', 'photo-owner@example.test', '{}'),
  ('b1000000-0000-4000-8000-000000000002', 'photo-member@example.test', '{}'),
  ('b1000000-0000-4000-8000-000000000003', 'photo-outside@example.test', '{}');
insert into public.households (id, name, created_by) values
  ('b2000000-0000-4000-8000-000000000001', 'Photo test', 'b1000000-0000-4000-8000-000000000001');
insert into public.household_members (household_id, user_id, role) values
  ('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'owner'),
  ('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000002', 'member');
insert into storage.objects (bucket_id, name) values
  ('roomie-profile-photos', 'b1000000-0000-4000-8000-000000000002/avatar'),
  ('roomie-profile-photos', 'b1000000-0000-4000-8000-000000000003/avatar'),
  ('roomie-profile-photos', 'invalid/avatar');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
-- Supabase Storage protects direct SQL deletes. This transaction-only flag
-- permits policy testing on disposable metadata fixtures, all rolled back.
select set_config('storage.allow_delete_query', 'true', true);
do $$
declare affected integer;
begin
  if (select count(*) from storage.objects where bucket_id = 'roomie-profile-photos') <> 1 then
    raise exception 'Household photo visibility is incorrect';
  end if;
  insert into storage.objects (bucket_id, name)
    values ('roomie-profile-photos', 'b1000000-0000-4000-8000-000000000001/avatar');
  update storage.objects set name = name
    where bucket_id = 'roomie-profile-photos' and name = 'b1000000-0000-4000-8000-000000000001/avatar';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'A member could not replace their own photo'; end if;
  begin
    insert into storage.objects (bucket_id, name)
      values ('roomie-profile-photos', 'b1000000-0000-4000-8000-000000000002/avatar');
    raise exception 'A member could upload to another user''s path';
  exception when insufficient_privilege then null; end;
  update storage.objects set name = 'b1000000-0000-4000-8000-000000000002/changed'
    where bucket_id = 'roomie-profile-photos' and name = 'b1000000-0000-4000-8000-000000000002/avatar';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'A member could replace another user''s photo'; end if;
  delete from storage.objects
    where bucket_id = 'roomie-profile-photos' and name = 'b1000000-0000-4000-8000-000000000002/avatar';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'A member could delete another user''s photo'; end if;
  delete from storage.objects
    where bucket_id = 'roomie-profile-photos' and name = 'b1000000-0000-4000-8000-000000000001/avatar';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'A member could not delete their own photo'; end if;
end $$;

select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000003', true);
do $$
begin
  if (select count(*) from storage.objects where bucket_id = 'roomie-profile-photos') <> 1
    or not exists (select 1 from storage.objects where bucket_id = 'roomie-profile-photos'
      and name = 'b1000000-0000-4000-8000-000000000003/avatar') then
    raise exception 'An outsider can see another user''s photo';
  end if;
end $$;

reset role;
update public.household_members set status = 'left'
  where user_id = 'b1000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'roomie-profile-photos'
    and name = 'b1000000-0000-4000-8000-000000000002/avatar') then
    raise exception 'A former household member''s photo is still visible';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  begin
    if exists (select 1 from storage.objects where bucket_id = 'roomie-profile-photos') then
      raise exception 'An anonymous user can see private photos';
    end if;
  exception when insufficient_privilege then null; end;
end $$;

rollback;
