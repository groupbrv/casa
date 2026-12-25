-- =====================================================================
-- BRV360 • Fase 2: Patrimônio e reserva
--   Bens (ativos) e dívidas (passivos) por área, com histórico mensal
--   para a evolução do patrimônio líquido. Itens marcados como "reserva"
--   formam a reserva financeira (meses de segurança).
--   O estoque das lojas entra automaticamente (vem do PDV), sem cadastro.
-- Rode depois do 06_equipe.sql.
-- =====================================================================
set search_path = public;

create table if not exists public.patrimonio_itens (
  id               uuid primary key default gen_random_uuid(),
  espaco_id        uuid not null references public.espacos(id),
  tipo             text not null check (tipo in ('ativo','passivo')),
  categoria        text not null check (categoria in ('imovel','veiculo','investimento','conta','equipamento','participacao','recebivel','outro_ativo',
                                                      'emprestimo','financiamento','cartao','outra_divida')),
  nome             text not null check (length(trim(nome)) between 1 and 120),
  valor            numeric(14,2) not null default 0 check (valor >= 0),
  percentual       numeric(5,2) not null default 100 check (percentual > 0 and percentual <= 100),
  liquidez         text check (liquidez in ('imediata','curto','longo')),
  reserva          boolean not null default false,
  data_avaliacao   date,
  fonte_avaliacao  text check (fonte_avaliacao is null or length(fonte_avaliacao) <= 120),
  observacoes      text check (observacoes is null or length(observacoes) <= 500),
  excluido_em      timestamptz,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_por   uuid,
  atualizado_em    timestamptz not null default now(),
  constraint reserva_so_ativo check (not reserva or tipo = 'ativo')
);
create index if not exists ix_patrimonio_espaco on public.patrimonio_itens (espaco_id) where excluido_em is null;

-- Fotografia mensal (para a evolução); uma linha por item e mês
create table if not exists public.patrimonio_historico (
  item_id      uuid not null references public.patrimonio_itens(id) on delete cascade,
  espaco_id    uuid not null references public.espacos(id),
  competencia  date not null check (extract(day from competencia) = 1),
  valor        numeric(14,2) not null check (valor >= 0),
  registrado_em timestamptz not null default now(),
  primary key (item_id, competencia)
);

alter table public.patrimonio_itens enable row level security;
alter table public.patrimonio_historico enable row level security;
do $$
declare t text;
begin
  foreach t in array array['patrimonio_itens','patrimonio_historico'] loop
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
  end loop;
end $$;

-- o histórico precisa ser da mesma área do item
create or replace function public.patrimonio_mesma_area() returns trigger language plpgsql as $$
begin
  if (select espaco_id from public.patrimonio_itens where id = new.item_id) is distinct from new.espaco_id then
    raise exception 'O histórico precisa ser da mesma área do item.';
  end if;
  return new;
end $$;
drop trigger if exists trg_mesma_area on public.patrimonio_historico;
create trigger trg_mesma_area before insert or update on public.patrimonio_historico for each row execute function public.patrimonio_mesma_area();

drop trigger if exists trg_carimbo on public.patrimonio_itens;
create trigger trg_carimbo before update on public.patrimonio_itens for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.patrimonio_itens;
create trigger trg_auditoria after insert or update or delete on public.patrimonio_itens for each row execute function public.registrar_auditoria();
