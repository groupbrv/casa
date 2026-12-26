-- =====================================================================
-- BRV360 • Fase 3: Orçamento por categoria
--   Um limite mensal por categoria e área, válido a partir de um mês
--   (e até um mês, se informado). O realizado vem das contas da área.
-- Rode depois do 07_patrimonio.sql.
-- =====================================================================
set search_path = public;

create table if not exists public.orcamentos (
  id             uuid primary key default gen_random_uuid(),
  espaco_id      uuid not null references public.espacos(id),
  categoria_id   uuid not null references public.cadastros(id),
  valor_mensal   numeric(12,2) not null check (valor_mensal > 0 and valor_mensal < 100000000),
  inicio         date not null check (extract(day from inicio) = 1),
  fim            date check (fim is null or (extract(day from fim) = 1 and fim >= inicio)),
  observacoes    text check (observacoes is null or length(observacoes) <= 300),
  excluido_em    timestamptz,
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
create index if not exists ix_orcamentos_espaco on public.orcamentos (espaco_id) where excluido_em is null;

-- a categoria precisa ser da mesma área do orçamento
create or replace function public.orcamento_mesma_area() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.cadastros c where c.id = new.categoria_id and c.espaco_id = new.espaco_id and c.tipo = 'categoria') then
    raise exception 'A categoria precisa ser desta área.';
  end if;
  return new;
end $$;
drop trigger if exists trg_mesma_area on public.orcamentos;
create trigger trg_mesma_area before insert or update on public.orcamentos for each row execute function public.orcamento_mesma_area();

alter table public.orcamentos enable row level security;
drop policy if exists ler on public.orcamentos;
drop policy if exists inserir on public.orcamentos;
drop policy if exists alterar on public.orcamentos;
drop policy if exists apagar on public.orcamentos;
create policy ler     on public.orcamentos for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id));
create policy inserir on public.orcamentos for insert to authenticated with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy alterar on public.orcamentos for update to authenticated using (public.pode_editar() and public.acesso_espaco(espaco_id)) with check (public.pode_editar() and public.acesso_espaco(espaco_id));
create policy apagar  on public.orcamentos for delete to authenticated using (public.e_admin() and public.acesso_espaco(espaco_id));
revoke all on public.orcamentos from anon, public;
grant select, insert, update, delete on public.orcamentos to authenticated;
grant select on public.orcamentos to service_role;

drop trigger if exists trg_carimbo on public.orcamentos;
create trigger trg_carimbo before update on public.orcamentos for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.orcamentos;
create trigger trg_auditoria after insert or update or delete on public.orcamentos for each row execute function public.registrar_auditoria();
