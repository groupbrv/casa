-- =====================================================================
-- BRV360 • 25/12/2026 • Planejamento estratégico
--   objetivos: objetivos anuais (crescimento, despesas, projeto, reserva…)
--     com prazo, responsável, valor-alvo e configuração (jsonb) do indicador.
--   objetivo_acoes: desdobramento em ações mensais e prioridades semanais,
--     com etapa, prazo, prioridade, responsável, status e custos.
-- Indicadores são calculados na tela a partir de dados reais (vendas,
-- contas, metas e aportes). Os objetivos e ações cadastrados NÃO ficam
-- neste arquivo (o repositório é público).
-- Rode depois do 10_metas_frentes.sql.
-- =====================================================================
set search_path = public;

create table if not exists public.objetivos (
  id             uuid primary key default gen_random_uuid(),
  espaco_id      uuid not null references public.espacos(id),
  ano            int not null check (ano between 2020 and 2100),
  ordem          int not null default 0,
  tipo           text not null check (tipo in ('faturamento','despesas','projeto','reserva','outro')),
  titulo         text not null check (length(titulo) between 1 and 120),
  descricao      text check (descricao is null or length(descricao) <= 1000),
  prazo          date,
  responsavel    text check (responsavel is null or length(responsavel) <= 60),
  valor_meta     numeric(12,2) check (valor_meta is null or (valor_meta >= 0 and valor_meta < 100000000)),
  config         jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object' and length(config::text) <= 4000),
  status         text not null default 'ativo' check (status in ('ativo','pausado','concluido')),
  excluido_em    timestamptz,
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
create index if not exists ix_objetivos_ano on public.objetivos (ano) where excluido_em is null;

create table if not exists public.objetivo_acoes (
  id             uuid primary key default gen_random_uuid(),
  objetivo_id    uuid not null references public.objetivos(id),
  espaco_id      uuid not null references public.espacos(id),
  titulo         text not null check (length(titulo) between 1 and 160),
  etapa          text check (etapa is null or length(etapa) <= 80),
  competencia    date not null check (extract(day from competencia) = 1),
  semana         smallint check (semana is null or semana between 1 and 5),
  prazo          date,
  prioridade     text not null default 'media' check (prioridade in ('alta','media','baixa')),
  responsavel    text check (responsavel is null or length(responsavel) <= 60),
  status         text not null default 'a_fazer' check (status in ('a_fazer','andamento','concluida','bloqueada')),
  custo_previsto numeric(12,2) check (custo_previsto is null or (custo_previsto >= 0 and custo_previsto < 100000000)),
  custo_real     numeric(12,2) check (custo_real is null or (custo_real >= 0 and custo_real < 100000000)),
  observacoes    text check (observacoes is null or length(observacoes) <= 500),
  ordem          int not null default 0,
  excluido_em    timestamptz,
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
create index if not exists ix_objetivo_acoes_obj on public.objetivo_acoes (objetivo_id) where excluido_em is null;

-- a ação fica sempre na mesma área do objetivo (as regras de acesso dependem disso)
create or replace function public.acao_mesma_area() returns trigger language plpgsql as $$
begin
  select o.espaco_id into new.espaco_id from public.objetivos o where o.id = new.objetivo_id;
  if new.espaco_id is null then raise exception 'Objetivo não encontrado.'; end if;
  return new;
end $$;
drop trigger if exists trg_mesma_area on public.objetivo_acoes;
create trigger trg_mesma_area before insert or update on public.objetivo_acoes for each row execute function public.acao_mesma_area();

do $$
declare t text;
begin
  foreach t in array array['objetivos','objetivo_acoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists ler on public.%I', t);
    execute format('drop policy if exists inserir on public.%I', t);
    execute format('drop policy if exists alterar on public.%I', t);
    execute format('drop policy if exists apagar on public.%I', t);
    execute format('create policy ler on public.%I for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id))', t);
    execute format('create policy inserir on public.%I for insert to authenticated with check (public.pode_editar() and public.acesso_espaco(espaco_id))', t);
    execute format('create policy alterar on public.%I for update to authenticated using (public.pode_editar() and public.acesso_espaco(espaco_id)) with check (public.pode_editar() and public.acesso_espaco(espaco_id))', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (public.e_admin() and public.acesso_espaco(espaco_id))', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select on public.%I to service_role', t);
    execute format('drop trigger if exists trg_carimbo on public.%I', t);
    execute format('create trigger trg_carimbo before update on public.%I for each row execute function public.carimbar()', t);
    execute format('drop trigger if exists trg_auditoria on public.%I', t);
    execute format('create trigger trg_auditoria after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;
