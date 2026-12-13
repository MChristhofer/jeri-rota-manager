-- CRM Comercial v1: dados separados de mensagens, reservas e bot.
-- IMPORTANTE: executar somente após validar com o ambiente de teste.
create table if not exists public.jr_crm_leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  telefone_whatsapp text not null check (telefone_whatsapp ~ '^[0-9]{10,15}$'),
  temperatura text not null default 'frio' check (temperatura in ('frio','morno','quente')),
  etapa text not null default 'novo' check (etapa in ('novo','atendimento','cotacao','negociacao','pagamento','fechado','perdido')),
  servico text check (servico is null or servico in ('transfer','passeio','hospedagem','pacote','roteiro','outro')),
  data_viagem date,
  passageiros integer check (passageiros between 1 and 500),
  valor_cotado numeric(12,2) check (valor_cotado >= 0),
  observacoes text check (length(observacoes) <= 3000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (owner_id, telefone_whatsapp)
);
create index if not exists jr_crm_leads_owner_etapa_idx on public.jr_crm_leads(owner_id,etapa);
alter table public.jr_crm_leads enable row level security;
revoke all on public.jr_crm_leads from anon;
grant select,insert,update on public.jr_crm_leads to authenticated;
create policy "jr_crm_select_own" on public.jr_crm_leads for select to authenticated using (owner_id = (select auth.uid()));
create policy "jr_crm_insert_own" on public.jr_crm_leads for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "jr_crm_update_own" on public.jr_crm_leads for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- V1: fichas restritas ao usuário autenticado, não compartilhadas com outros atendentes.


-- Uma ficha de cliente pode conter várias oportunidades comerciais.
-- Cada oportunidade é isolada por usuário e telefone; não altera conversas.
create table if not exists public.jr_crm_oportunidades (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  telefone_whatsapp text not null check (telefone_whatsapp ~ '^[0-9]{10,15}$'),
  titulo text not null check (char_length(trim(titulo)) between 1 and 120),
  etapa text not null default 'novo' check (etapa in ('novo','atendimento','cotacao','negociacao','pagamento','fechado','perdido')),
  servico text check (servico is null or servico in ('transfer','passeio','hospedagem','pacote','roteiro','outro')),
  data_viagem date,
  valor_cotado numeric(12,2) check (valor_cotado >= 0),
  proximo_contato date,
  observacoes text check (char_length(observacoes) <= 3000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists jr_crm_op_owner_phone_idx
  on public.jr_crm_oportunidades (owner_id, telefone_whatsapp, criado_em desc);
create index if not exists jr_crm_op_owner_etapa_idx
  on public.jr_crm_oportunidades (owner_id, etapa);
alter table public.jr_crm_oportunidades enable row level security;
revoke all on public.jr_crm_oportunidades from anon;
revoke all on public.jr_crm_oportunidades from authenticated;
grant select,insert,update,delete on public.jr_crm_oportunidades to authenticated;
create policy "jr_crm_op_select_own" on public.jr_crm_oportunidades
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "jr_crm_op_insert_own" on public.jr_crm_oportunidades
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "jr_crm_op_update_own" on public.jr_crm_oportunidades
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "jr_crm_op_delete_own" on public.jr_crm_oportunidades
  for delete to authenticated using (owner_id = (select auth.uid()));
