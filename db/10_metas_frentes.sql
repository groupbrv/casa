-- =====================================================================
-- BRV360 • 25/12/2026 • Metas por frente (empresas e pessoa)
--   1) metas_faturamento ganha "pessoa": uma meta pode ser de uma área
--      (empresa) ou da renda pessoal de alguém, guardada na área Casa.
--      A unicidade passa a considerar a pessoa.
--   2) faturamento_realizado: realizado mensal lançado à mão para as
--      frentes sem integração (Hub e renda pessoal). As lojas continuam
--      com o realizado vindo das vendas sincronizadas.
-- Os valores das metas NÃO ficam neste arquivo (o repositório é público).
-- Rode depois do 09_fichas_5w2h.sql.
-- =====================================================================
set search_path = public;

alter table public.metas_faturamento add column if not exists pessoa text;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.metas_faturamento'::regclass and conname = 'metas_faturamento_pessoa_check') then
    alter table public.metas_faturamento add constraint metas_faturamento_pessoa_check check (pessoa is null or pessoa ~ '^[a-z]{2,20}$');
  end if;
end $$;
drop index if exists public.ux_metas_faturamento;
create unique index if not exists ux_metas_faturamento on public.metas_faturamento (espaco_id, coalesce(pessoa, ''), horizonte, periodo_inicio)
  where excluido_em is null;

create table if not exists public.faturamento_realizado (
  id             uuid primary key default gen_random_uuid(),
  espaco_id      uuid not null references public.espacos(id),
  pessoa         text check (pessoa is null or pessoa ~ '^[a-z]{2,20}$'),
  competencia    date not null check (extract(day from competencia) = 1),
  valor          numeric(12,2) not null check (valor >= 0 and valor < 100000000),
  observacoes    text check (observacoes is null or length(observacoes) <= 300),
  excluido_em    timestamptz,
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
create unique index if not exists ux_faturamento_realizado on public.faturamento_realizado (espaco_id, coalesce(pessoa, ''), competencia)
  where excluido_em is null;

alter table public.faturamento_realizado enable row level security;
drop policy if exists ler on public.faturamento_realizado;
drop policy if exists inserir on public.faturamento_realizado;
drop policy if exists alterar on public.faturamento_realizado;
drop policy if exists apagar on public.faturamento_realizado;
create policy ler     on public.faturamento_realizado for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id));
create policy inserir on public.faturamento_realizado for insert to authenticated with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy alterar on public.faturamento_realizado for update to authenticated using (public.pode_editar() and public.acesso_espaco(espaco_id)) with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy apagar  on public.faturamento_realizado for delete to authenticated using (public.e_admin() and public.acesso_espaco(espaco_id));
revoke all on public.faturamento_realizado from anon, public;
grant select, insert, update, delete on public.faturamento_realizado to authenticated;
grant select on public.faturamento_realizado to service_role;
drop trigger if exists trg_carimbo on public.faturamento_realizado;
create trigger trg_carimbo before update on public.faturamento_realizado for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.faturamento_realizado;
create trigger trg_auditoria after insert or update or delete on public.faturamento_realizado for each row execute function public.registrar_auditoria();
