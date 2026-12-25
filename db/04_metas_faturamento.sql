-- =====================================================================
-- BRV360 • Metas de faturamento (planejamento de 12, 6 e 3 meses + mensal)
--          e correções de segurança encontradas no diagnóstico de dez/2026.
-- Rode depois do 03_espacos.sql. Tudo é aditivo: nenhum dado existente muda.
-- =====================================================================
set search_path = public;

-- ---------------------------------------------------------------------
-- 1) Metas de faturamento por área
--    horizonte: ano (12 meses) > semestre (6) > trimestre (3) > mes
--    valor em branco (null) = meta ainda não definida ("A configurar")
-- ---------------------------------------------------------------------
create table if not exists public.metas_faturamento (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null references public.espacos(id),
  horizonte       text not null check (horizonte in ('ano','semestre','trimestre','mes')),
  periodo_inicio  date not null check (extract(day from periodo_inicio) = 1),
  valor           numeric(12,2) check (valor is null or (valor > 0 and valor < 100000000)),
  observacoes     text check (observacoes is null or length(observacoes) <= 500),
  excluido_em     timestamptz,
  criado_por      uuid default auth.uid(),
  criado_em       timestamptz not null default now(),
  atualizado_por  uuid,
  atualizado_em   timestamptz not null default now(),
  constraint mf_periodo_alinhado check (
       (horizonte = 'ano'       and extract(month from periodo_inicio) = 1)
    or (horizonte = 'semestre'  and extract(month from periodo_inicio) in (1, 7))
    or (horizonte = 'trimestre' and extract(month from periodo_inicio) in (1, 4, 7, 10))
    or  horizonte = 'mes')
);
-- Uma meta por área, horizonte e período
create unique index if not exists ux_metas_faturamento on public.metas_faturamento (espaco_id, horizonte, periodo_inicio)
  where excluido_em is null;
create index if not exists ix_metas_faturamento_espaco on public.metas_faturamento (espaco_id, periodo_inicio);

alter table public.metas_faturamento enable row level security;

drop trigger if exists trg_carimbo on public.metas_faturamento;
create trigger trg_carimbo before update on public.metas_faturamento for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.metas_faturamento;
create trigger trg_auditoria after insert or update or delete on public.metas_faturamento for each row execute function public.registrar_auditoria();

drop policy if exists ler on public.metas_faturamento;
drop policy if exists inserir on public.metas_faturamento;
drop policy if exists alterar on public.metas_faturamento;
drop policy if exists apagar on public.metas_faturamento;
create policy ler     on public.metas_faturamento for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id));
create policy inserir on public.metas_faturamento for insert to authenticated with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy alterar on public.metas_faturamento for update to authenticated using (public.pode_editar() and public.acesso_espaco(espaco_id)) with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy apagar  on public.metas_faturamento for delete to authenticated using (public.e_admin() and public.acesso_espaco(espaco_id));

revoke all on public.metas_faturamento from anon, public;
grant select, insert, update, delete on public.metas_faturamento to authenticated;
grant select on public.metas_faturamento to service_role;

-- ---------------------------------------------------------------------
-- 2) Segurança: o usuário não pode mudar as próprias áreas nem o e-mail
--    (antes, a regra só travava papel e situação; quem tinha acesso a uma
--    área só podia liberar todas para si mesmo).
-- ---------------------------------------------------------------------
drop policy if exists alterar_proprio on public.perfis;
create policy alterar_proprio on public.perfis for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and papel   =                    (select p.papel   from public.perfis p where p.user_id = auth.uid())
    and ativo   =                    (select p.ativo   from public.perfis p where p.user_id = auth.uid())
    and espacos is not distinct from (select p.espacos from public.perfis p where p.user_id = auth.uid())
    and email   is not distinct from (select p.email   from public.perfis p where p.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------
-- 3) Segurança: nada para visitantes sem login (anon)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
revoke execute on function public.acesso_espaco(uuid), public.meu_papel(), public.pode_ler(), public.pode_editar(),
  public.e_admin(), public.hoje() from anon, public;
grant execute on function public.acesso_espaco(uuid), public.meu_papel(), public.pode_ler(), public.pode_editar(),
  public.e_admin(), public.hoje() to authenticated;
