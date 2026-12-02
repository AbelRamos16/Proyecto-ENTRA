begin;

create table if not exists public.entra_collaboration_likes (
  collaboration_id bigint not null references public.entra_collaborations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collaboration_id, user_id)
);

create table if not exists public.entra_collaboration_comments (
  id bigint generated always as identity primary key,
  collaboration_id bigint not null references public.entra_collaborations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists entra_collaboration_comments_public_idx
  on public.entra_collaboration_comments (collaboration_id, created_at);

alter table public.entra_collaboration_likes enable row level security;
alter table public.entra_collaboration_comments enable row level security;

commit;
