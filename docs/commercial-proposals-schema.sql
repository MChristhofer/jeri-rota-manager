create table public.commercial_proposals (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1200000),
 status text not null default 'Rascunho' check (status in ('Rascunho','Enviada','Em negociação','Aceita','Recusada','Expirada')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index commercial_proposals_owner_updated_idx on public.commercial_proposals(owner_id,updated_at desc);
alter table public.commercial_proposals enable row level security;
revoke all on public.commercial_proposals from public, anon, authenticated;
grant select,insert,update on public.commercial_proposals to authenticated;
create policy commercial_proposals_select on public.commercial_proposals for select to authenticated using ((select auth.uid()) = owner_id and (select auth.jwt()->>'email') is distinct from 'financeiro@jerirota.com.br' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy commercial_proposals_insert on public.commercial_proposals for insert to authenticated with check ((select auth.uid()) = owner_id and (select auth.jwt()->>'email') is distinct from 'financeiro@jerirota.com.br' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy commercial_proposals_update on public.commercial_proposals for update to authenticated using ((select auth.uid()) = owner_id and (select auth.jwt()->>'email') is distinct from 'financeiro@jerirota.com.br' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true') with check ((select auth.uid()) = owner_id and (select auth.jwt()->>'email') is distinct from 'financeiro@jerirota.com.br' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
