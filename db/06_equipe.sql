-- =====================================================================
-- BRV360 • Equipe (pagamento, metas individuais)
--   equipe_dados guarda, no mesmo formato do Wilma, a equipe, as regras de
--   comissão e a folha de cada mês. Só administradores leem e gravam.
--   Fichas cadastrais (CPF, endereço) NÃO são importadas: ficam no backup
--   privado do Wilma no Drive.
-- Rode depois do 05_vendas_pdv.sql.
-- =====================================================================
set search_path = public;

create table if not exists public.equipe_dados (
  chave          text primary key check (chave ~ '^(equipe|folha_regras|folha_\d{4}-\d{2}(_V_[A-Za-z0-9]+)?)$'),
  dados          jsonb not null,
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
alter table public.equipe_dados enable row level security;
drop policy if exists ler on public.equipe_dados;
drop policy if exists inserir on public.equipe_dados;
drop policy if exists alterar on public.equipe_dados;
drop policy if exists apagar on public.equipe_dados;
create policy ler     on public.equipe_dados for select to authenticated using (public.e_admin());
create policy inserir on public.equipe_dados for insert to authenticated with check (public.e_admin());
create policy alterar on public.equipe_dados for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy apagar  on public.equipe_dados for delete to authenticated using (public.e_admin());
revoke all on public.equipe_dados from anon, public;
grant select, insert, update, delete on public.equipe_dados to authenticated;
grant select on public.equipe_dados to service_role;
drop trigger if exists trg_carimbo on public.equipe_dados;
create trigger trg_carimbo before update on public.equipe_dados for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.equipe_dados;
create trigger trg_auditoria after insert or update or delete on public.equipe_dados for each row execute function public.registrar_auditoria('chave');

-- Os dados (equipe, salários, parâmetros) NÃO ficam neste repositório, que é público:
-- são carregados direto no banco a partir do backup privado do Wilma.
