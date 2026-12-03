-- Crea los chats que falten para propuestas aceptadas antes de que
-- la aplicación garantizara la fila de colaboración al aceptar.
-- Se puede volver a ejecutar sin duplicar colaboraciones.
begin;

insert into public.entra_collaborations (
  proposal_id,
  project_id,
  artist_id,
  collaborator_id
)
select
  proposal.id,
  proposal.project_id,
  proposal.recipient_id,
  proposal.applicant_id
from public.entra_proposals as proposal
where proposal.status = 'accepted'
  and proposal.recipient_id <> proposal.applicant_id
on conflict (proposal_id) do nothing;

commit;
