-- v25 (2 déc. 2026) : la liste des cadeaux en vrai n'est plus dans le code (dépôt public).
-- Elle est gardée dans public.app_secrets (name = 'gifts', value = JSON { "giver": "Prénom", "items": [{ "id", "n", "d", "price" }] })
-- et lue par l'appli avec my_gifts(), seulement pour les comptes activés dans /admin (table gift_access).
-- Ajout seulement : aucune donnée supprimée. Les identifiants des cadeaux doivent rester dans la liste de gift_claims_gift_check.
create or replace function public.my_gifts()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.gift_access a where a.user_id = auth.uid())
    then (select s.value::jsonb from public.app_secrets s where s.name = 'gifts')
    else null
  end;
$$;
revoke all on function public.my_gifts() from public, anon;
grant execute on function public.my_gifts() to authenticated;
