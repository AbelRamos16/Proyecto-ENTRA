-- Audio privado en Storage y material de lanzamiento compartible.
-- Ejecutar después de 20261201_collaboration_features.sql.
begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('entra-audio','entra-audio',false,26214400,array['audio/mpeg','audio/wav'])
on conflict(id) do update set
  public=false,
  file_size_limit=26214400,
  allowed_mime_types=array['audio/mpeg','audio/wav'];

alter table public.projects
  add column if not exists audio_storage_path text;
alter table public.projects alter column audio_bytes drop not null;

alter table public.entra_proposals
  add column if not exists audio_storage_path text;
alter table public.entra_proposals alter column audio_bytes drop not null;
alter table public.entra_proposals
  drop constraint if exists entra_proposal_audio_complete;
alter table public.entra_proposals
  add constraint entra_proposal_audio_complete check(
    (
      audio_bytes is null and audio_storage_path is null
      and audio_mime is null and audio_duration is null
    )
    or
    (
      (audio_bytes is not null or audio_storage_path is not null)
      and not(audio_bytes is not null and audio_storage_path is not null)
      and audio_mime is not null and audio_duration is not null
    )
  );

alter table public.entra_collaborations
  add column if not exists result_title text not null default '',
  add column if not exists result_link text not null default '',
  add column if not exists result_audio_path text,
  add column if not exists result_audio_mime text,
  add column if not exists result_label_id uuid references public.profiles(id) on delete set null;
alter table public.entra_collaborations
  add column if not exists artist_completed boolean not null default false,
  add column if not exists collaborator_completed boolean not null default false,
  add column if not exists artist_share_result boolean not null default false,
  add column if not exists collaborator_share_result boolean not null default false;

alter table public.profiles
  add column if not exists account_type text not null default 'artist',
  add column if not exists label_name text not null default '',
  add column if not exists label_website text not null default '';
alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check check(account_type in ('artist','label'));

alter table public.projects drop constraint if exists projects_audio_bytes_check;
alter table public.projects drop constraint if exists projects_audio_bytes_not_null;

create or replace function public.entra_validate_publication()
returns trigger language plpgsql set search_path=public as $$
begin
 if new.publication_status='published' then
  if new.title is null or char_length(btrim(new.title))<3 or new.genre_id is null or new.instrument_id is null or new.collaboration_id is null
   or (
     new.audio_storage_path is null
     and (new.audio_bytes is null or octet_length(new.audio_bytes)=0)
   )
   or coalesce(new.audio_name,'')=''
   or new.audio_duration is null or not(new.audio_duration>0 and new.audio_duration<'Infinity'::float8)
   or new.hook_start is null or new.hook_end is null or not(new.hook_start>=0 and new.hook_start<new.hook_end and new.hook_end<=new.audio_duration) then
    raise exception 'Para publicar, completa la ficha, adjunta una demo y marca un hook válido.' using errcode='23514';
  end if;
  if new.status='Borrador' then new.status='Buscando colaboración'; end if;
  if tg_op='INSERT' then new.published_at=now();
  elsif old.publication_status<>'published' then new.published_at=now();
  else new.published_at=old.published_at; end if;
 else new.published_at=null;
 end if;
 return new;
end $$;

drop function if exists public.entra_submit_proposal(uuid,bigint,text,bytea,text,double precision);
create or replace function public.entra_submit_proposal(
 p_actor uuid,p_project bigint,p_message text,p_audio_path text,p_mime text,p_duration double precision
) returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare p public.projects%rowtype; result bigint;
begin
 if not exists(select 1 from public.profiles where id=p_actor) then
  raise exception 'Cuenta no válida.' using errcode='42501';
 end if;
 if char_length(btrim(p_message))<5 or char_length(btrim(p_message))>1000 then
  raise exception 'Describe tu aporte en entre 5 y 1000 caracteres.' using errcode='22023';
 end if;
 select * into p from public.projects
  where id=p_project and publication_status='published' and not moderation_hidden for share;
 if not found then raise exception 'Proyecto no disponible.' using errcode='P0002'; end if;
 if p.owner_id=p_actor then raise exception 'No puedes proponer a tu propio proyecto.' using errcode='42501'; end if;
 if p_audio_path is not null then
  if p_audio_path not like 'proposals/'||p_actor::text||'/%'
   or not exists(select 1 from storage.objects where bucket_id='entra-audio' and name=p_audio_path) then
   raise exception 'La muestra no pertenece a esta propuesta.' using errcode='42501';
  end if;
  if p_mime not in ('audio/wav','audio/mpeg') or p_duration is null or p_duration<0.5 or p_duration>60.1 then
   raise exception 'La muestra debe ser WAV o MP3 de 0,5 a 60 segundos.' using errcode='22023';
  end if;
 else
  p_mime:=null;p_duration:=null;
 end if;
 insert into public.entra_proposals(
  project_id,applicant_id,recipient_id,message,audio_bytes,audio_storage_path,audio_mime,audio_duration,hook_start,hook_end
 ) values(
  p.id,p_actor,p.owner_id,btrim(p_message),null,p_audio_path,p_mime,p_duration,p.hook_start,p.hook_end
 ) returning id into result;
 return result;
end $$;

revoke all on function public.entra_validate_publication() from public,anon,authenticated;
revoke all on function public.entra_submit_proposal(uuid,bigint,text,text,text,double precision) from public,anon,authenticated;
grant execute on function public.entra_submit_proposal(uuid,bigint,text,text,text,double precision) to service_role;

create or replace function public.entra_confirm_collaboration_completion(
 p_actor uuid,p_collaboration bigint,p_result_note text,p_share_result boolean,
 p_result_title text,p_result_link text,p_audio_path text,p_audio_mime text,p_label_id uuid
) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.entra_collaborations%rowtype; artist_done boolean; collaborator_done boolean; artist_share boolean; collaborator_share boolean; final_state text;
begin
 select * into c from public.entra_collaborations
  where id=p_collaboration and status='active'
   and (artist_id=p_actor or collaborator_id=p_actor) for update;
 if not found then raise exception 'Colaboración no encontrada o ya cerrada.' using errcode='P0002'; end if;
 if char_length(btrim(coalesce(p_result_note,'')))>0 and char_length(btrim(p_result_note))<10 then
  raise exception 'Registra qué ocurrió en al menos 10 caracteres.' using errcode='22023';
 end if;
 if char_length(coalesce(p_result_title,''))>120 or char_length(coalesce(p_result_link,''))>1000
  or (coalesce(p_result_link,'')<>'' and p_result_link !~* '^https?://') then
  raise exception 'El título o enlace del lanzamiento no es válido.' using errcode='22023';
 end if;
 if p_audio_path is not null and (
  p_audio_path not like 'releases/'||p_actor::text||'/%'
  or p_audio_mime not in ('audio/wav','audio/mpeg')
  or not exists(select 1 from storage.objects where bucket_id='entra-audio' and name=p_audio_path)
 ) then raise exception 'El audio final no pertenece a este usuario.' using errcode='42501'; end if;
 if p_label_id is not null and not exists(select 1 from public.profiles where id=p_label_id and account_type='label') then
  raise exception 'Discográfica no válida.' using errcode='22023';
 end if;
 if char_length(coalesce(c.result_note,''))=0 and char_length(btrim(coalesce(p_result_note,'')))<10 then
  raise exception 'La primera confirmación debe describir qué ocurrió en al menos 10 caracteres.' using errcode='22023';
 end if;
 artist_done:=c.artist_completed;collaborator_done:=c.collaborator_completed;
 artist_share:=c.artist_share_result;collaborator_share:=c.collaborator_share_result;
 if p_actor=c.artist_id then artist_done:=true;artist_share:=p_share_result;
 else collaborator_done:=true;collaborator_share:=p_share_result; end if;
 final_state:=case when artist_done and collaborator_done then 'completed' else 'waiting' end;
 update public.entra_collaborations set
  artist_completed=artist_done,collaborator_completed=collaborator_done,
  artist_share_result=artist_share,collaborator_share_result=collaborator_share,
  result_note=coalesce(nullif(btrim(p_result_note),''),result_note),
  result_title=coalesce(nullif(btrim(p_result_title),''),result_title),
  result_link=coalesce(nullif(btrim(p_result_link),''),result_link),
  result_audio_path=coalesce(p_audio_path,result_audio_path),
  result_audio_mime=coalesce(p_audio_mime,result_audio_mime),
  result_label_id=coalesce(p_label_id,result_label_id),
  share_result=(final_state='completed' and artist_share and collaborator_share),
  status=case when final_state='completed' then 'completed' else 'active' end,
  closed_at=case when final_state='completed' then now() else null end
 where id=p_collaboration;
 if final_state='waiting' then
  insert into public.entra_notifications(user_id,kind,message)
  values(case when p_actor=c.artist_id then c.collaborator_id else c.artist_id end,'collaboration','Tu compañero registró el resultado. Confirma también para cerrar la colaboración.');
 end if;
 return final_state;
end $$;

revoke all on function public.entra_confirm_collaboration_completion(uuid,bigint,text,boolean,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.entra_confirm_collaboration_completion(uuid,bigint,text,boolean,text,text,text,text,uuid) to service_role;

create index if not exists entra_collaborations_result_label_idx
  on public.entra_collaborations(result_label_id) where result_label_id is not null;

commit;
