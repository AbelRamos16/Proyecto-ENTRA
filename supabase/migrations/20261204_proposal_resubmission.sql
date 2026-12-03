-- Permite volver a proponer cuando la propuesta anterior fue retirada/eliminada.
-- Conserva el bloqueo si ya hay una propuesta pendiente o aceptada.
begin;

alter table public.entra_proposals
  drop constraint if exists entra_proposals_project_id_applicant_id_key;

delete from public.entra_proposals
where status='withdrawn';

create unique index if not exists entra_proposals_one_active_per_artist_project
  on public.entra_proposals(project_id,applicant_id)
  where status='pending';

-- Quita avisos viejos de propuestas retiradas que ya no tienen una propuesta pendiente.
delete from public.entra_notifications n
where n.kind='proposal'
  and n.project_id is not null
  and not exists (
    select 1
    from public.entra_proposals p
    where p.project_id=n.project_id
      and p.recipient_id=n.user_id
      and p.status='pending'
  );

commit;
