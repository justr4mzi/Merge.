-- v26 (5 déc. 2026) : discussions du Prof rangées une par ligne, au lieu d'un seul gros bloc merge.prof dans user_kv
-- (le bloc grossissait sans fin, était coupé à 190 Ko pour la synchro, et un appareil écrasait l'autre).
-- Ajout seulement : rien n'est supprimé. L'ancien bloc reste dans user_kv ; l'appli le recopie ici au premier lancement.
create table if not exists public.prof_convs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 40),
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.prof_convs enable row level security;
create policy "prof_convs_select_own" on public.prof_convs for select to authenticated using (user_id = (select auth.uid()));
create policy "prof_convs_insert_own" on public.prof_convs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "prof_convs_update_own" on public.prof_convs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index if not exists prof_convs_user_updated on public.prof_convs (user_id, updated_at desc);
-- Une discussion pèse au plus ~400 Ko (40 messages).
alter table public.prof_convs add constraint prof_convs_size check (pg_column_size(data) < 600000);
