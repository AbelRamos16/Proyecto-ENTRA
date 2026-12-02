-- Medios públicos opcionales para perfiles de artista.
-- Los archivos se escriben desde el servidor autenticado; la lectura es pública.
begin;

alter table public.profiles
  add column if not exists avatar_path text,
  add column if not exists banner_path text;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('entra-artist-media','entra-artist-media',true,5242880,array['image/png','image/jpeg','image/webp'])
on conflict(id) do update set
  public=true,
  file_size_limit=5242880,
  allowed_mime_types=array['image/png','image/jpeg','image/webp'];

drop policy if exists "Public read artist profile media" on storage.objects;
create policy "Public read artist profile media"
  on storage.objects for select
  using(bucket_id='entra-artist-media');

commit;
