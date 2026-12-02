begin;

-- Quita los triggers mientras se insertan los tipos generales.
drop trigger if exists entra_catalog_validation
  on public.entra_catalog_items;

drop trigger if exists entra_project_catalog_validation
  on public.projects;

-- Permite que Voz, Instrumento y Producción no tengan instrumento asociado.
alter table public.entra_catalog_items
  drop constraint if exists entra_catalog_items_check;

alter table public.entra_catalog_items
  drop constraint if exists entra_catalog_parent_rule;

alter table public.entra_catalog_items
  add constraint entra_catalog_parent_rule
  check (
    (kind = 'collaboration'
      and (
        parent_id is not null
        or name in ('Voz', 'Instrumento', 'Producción')
      )
    )
    or
    (kind <> 'collaboration' and parent_id is null)
  );

insert into public.entra_catalog_items (kind, name, parent_id)
values
  ('collaboration', 'Voz', null),
  ('collaboration', 'Instrumento', null),
  ('collaboration', 'Producción', null)
on conflict do nothing;

create or replace function public.entra_validate_catalog()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind then
      raise exception 'No se permite cambiar el tipo de catálogo.';
    end if;

    if new.parent_id is distinct from old.parent_id
      and exists (
        select 1
        from public.projects
        where collaboration_id = old.id
      ) then
      raise exception 'No se puede cambiar el instrumento de una colaboración utilizada.';
    end if;
  end if;

  if new.kind = 'collaboration' and new.parent_id is not null then
    perform 1
    from public.entra_catalog_items
    where id = new.parent_id
      and kind = 'instrument'
      and (active or not new.active)
    for share;

    if not found then
      raise exception 'Selecciona un instrumento activo.';
    end if;
  end if;

  if new.kind = 'collaboration'
    and new.parent_id is null
    and new.name not in ('Voz', 'Instrumento', 'Producción') then
    raise exception 'Selecciona una categoría general de colaboración válida.';
  end if;

  return new;
end;
$$;

create trigger entra_catalog_validation
before insert or update on public.entra_catalog_items
for each row execute function public.entra_validate_catalog();

create or replace function public.entra_validate_project_catalog()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  g text;
  i text;
  c text;
begin
  select name into g
  from public.entra_catalog_items
  where id = new.genre_id and kind = 'genre' and active
  for share;

  if g is null then
    raise exception 'Selecciona un género activo.' using errcode = '23514';
  end if;

  select name into i
  from public.entra_catalog_items
  where id = new.instrument_id and kind = 'instrument' and active
  for share;

  if i is null then
    raise exception 'Selecciona un instrumento activo.' using errcode = '23514';
  end if;

  select name into c
  from public.entra_catalog_items
  where id = new.collaboration_id and kind = 'collaboration' and active
  for share;

  if c is null then
    raise exception 'Selecciona un tipo de colaboración activo.' using errcode = '23514';
  end if;

  new.genre = g;
  new.need = c || ' · ' || i;

  return new;
end;
$$;

create trigger entra_project_catalog_validation
before insert or update on public.projects
for each row execute function public.entra_validate_project_catalog();

commit;