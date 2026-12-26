-- =====================================================================
-- BRV360 • 25/12/2026
--   1) Fichas cadastrais da equipe (vindas do Wilma) em equipe_dados,
--      com a chave ficha_<id>. Continua visível só para administradores.
--   2) Plano 5W2H em cada meta de faturamento (coluna plano).
-- Os dados das fichas NÃO ficam neste arquivo (o repositório é público):
-- são gravados direto no banco.
-- Rode depois do 08_orcamento.sql.
-- =====================================================================
set search_path = public;

do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.equipe_dados'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%chave%'
  loop
    execute format('alter table public.equipe_dados drop constraint %I', c);
  end loop;
end $$;
alter table public.equipe_dados add constraint equipe_dados_chave_check
  check (chave ~ '^(equipe|folha_regras|folha_\d{4}-\d{2}(_V_[A-Za-z0-9]+)?|ficha_[A-Za-z0-9]{1,30})$');

alter table public.metas_faturamento add column if not exists plano jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.metas_faturamento'::regclass and conname = 'metas_faturamento_plano_check') then
    alter table public.metas_faturamento add constraint metas_faturamento_plano_check
      check (plano is null or (jsonb_typeof(plano) = 'object' and length(plano::text) <= 4000));
  end if;
end $$;
