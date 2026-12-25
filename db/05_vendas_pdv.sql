-- =====================================================================
-- BRV360 • Vendas dos PDVs (espelho das planilhas, sem alterar os PDVs)
--   A rotina "BRV360 Sincronização" (Apps Script do proprietário) lê as abas
--   que o painel Wilma usa (vendas, itens, pagamentos, devoluções, produtos,
--   movimentos, condicionais, comissões, usuários e configuração) e substitui o
--   espelho a cada execução. Dados pessoais de clientes e PINs
--   não são enviados.
--   Autenticação da rotina: um código aleatório gerado pela própria rotina,
--   registrado UMA vez durante uma janela de 15 minutos aberta por um
--   administrador no BRV360. O banco guarda só o hash do código.
-- Rode depois do 04_metas_faturamento.sql.
-- =====================================================================
set search_path = public;

-- Espelho das linhas das planilhas (cada linha = um objeto {coluna: valor})
create table if not exists public.pdv_linhas (
  espaco_id  uuid not null references public.espacos(id),
  aba        text not null check (aba in ('Vendas','ItensVenda','Pagamentos','Devolucoes','Usuarios','Config','Produtos','Movimentos','Condicionais','CondicionalItens','ComissaoRegras','ComissaoCompetencias','ComissaoApuracao','ComissaoAjustes','ComissaoPagamentos','VendedorCorrecoes')),
  idx        int  not null check (idx >= 0),
  dados      jsonb not null,
  primary key (espaco_id, aba, idx)
);

-- Registro de cada sincronização
create table if not exists public.pdv_sincronizacoes (
  id         bigint generated always as identity primary key,
  espaco_id  uuid not null references public.espacos(id),
  aba        text not null,
  linhas     int not null,
  quando     timestamptz not null default now()
);
create index if not exists ix_pdv_sinc_quando on public.pdv_sincronizacoes (espaco_id, quando desc);

-- Configuração da rotina (uma linha só)
create table if not exists public.sync_config (
  id                   int primary key default 1 check (id = 1),
  token_hash           text,
  registro_aberto_ate  timestamptz,
  registrado_em        timestamptz
);
insert into public.sync_config (id) values (1) on conflict do nothing;

alter table public.pdv_linhas enable row level security;
alter table public.pdv_sincronizacoes enable row level security;
alter table public.sync_config enable row level security;

drop policy if exists ler on public.pdv_linhas;
create policy ler on public.pdv_linhas for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id));
drop policy if exists ler on public.pdv_sincronizacoes;
create policy ler on public.pdv_sincronizacoes for select to authenticated using (public.pode_ler() and public.acesso_espaco(espaco_id));
-- sync_config: nenhum acesso direto (só pelas funções abaixo)

revoke all on public.pdv_linhas, public.pdv_sincronizacoes, public.sync_config from anon, public, authenticated;
grant select on public.pdv_linhas, public.pdv_sincronizacoes to authenticated;
grant select on public.pdv_linhas, public.pdv_sincronizacoes to service_role;

-- Situação da rotina (para a tela de Configurações)
create or replace function public.sync_situacao() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'registrada', (select token_hash is not null from public.sync_config where id = 1),
    'registrado_em', (select registrado_em from public.sync_config where id = 1),
    'janela_aberta_ate', (select case when registro_aberto_ate > now() then registro_aberto_ate end from public.sync_config where id = 1),
    'ultima', (select json_object_agg(e.slug, x.quando) from (select espaco_id, max(quando) quando from public.pdv_sincronizacoes group by espaco_id) x join public.espacos e on e.id = x.espaco_id)
  ) where public.pode_ler()
$$;

-- Administrador abre a janela de 15 minutos para (re)registrar a rotina
create or replace function public.sync_abrir_registro() returns timestamptz
language plpgsql security definer set search_path = public as $$
declare ate timestamptz := now() + interval '15 minutes';
begin
  if not public.e_admin() then raise exception 'Apenas administradores.'; end if;
  update public.sync_config set registro_aberto_ate = ate where id = 1;
  return ate;
end $$;

-- A rotina registra o próprio código (só funciona com a janela aberta; fecha a janela)
create or replace function public.sync_registrar(p_token text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_token is null or length(p_token) < 48 or length(p_token) > 200 then raise exception 'Código inválido.'; end if;
  update public.sync_config
     set token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex'), registrado_em = now(), registro_aberto_ate = null
   where id = 1 and registro_aberto_ate > now();
  if not found then raise exception 'Registro fechado. Um administrador precisa abrir o registro no BRV360 (Configurações).'; end if;
  return true;
end $$;

-- A rotina envia uma aba inteira de uma loja; o espelho é substituído de uma vez
create or replace function public.pdv_sincronizar(p_token text, p_loja text, p_aba text, p_linhas jsonb) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare esp uuid; n int;
begin
  if p_token is null or (select token_hash from public.sync_config where id = 1) is distinct from encode(extensions.digest(p_token, 'sha256'), 'hex') then
    raise exception 'Não autorizado.';
  end if;
  if p_loja not in ('bravus','bravinhos') then raise exception 'Loja inválida.'; end if;
  if p_aba not in ('Vendas','ItensVenda','Pagamentos','Devolucoes','Usuarios','Config','Produtos','Movimentos','Condicionais','CondicionalItens','ComissaoRegras','ComissaoCompetencias','ComissaoApuracao','ComissaoAjustes','ComissaoPagamentos','VendedorCorrecoes') then raise exception 'Aba inválida.'; end if;
  if jsonb_typeof(p_linhas) <> 'array' then raise exception 'Formato inválido.'; end if;
  n := jsonb_array_length(p_linhas);
  if n > 20000 then raise exception 'Linhas demais (%).', n; end if;
  if exists (select 1 from jsonb_array_elements(p_linhas) x where jsonb_typeof(x) <> 'object') then raise exception 'Formato inválido.'; end if;
  -- PIN e dados pessoais nunca entram no espelho, mesmo se forem enviados
  if p_aba = 'Usuarios' and exists (select 1 from jsonb_array_elements(p_linhas) x where x ? 'PIN Hash' or x ? 'Salt') then raise exception 'Usuarios não pode conter PIN.'; end if;
  if p_aba in ('Vendas','Condicionais') and exists (select 1 from jsonb_array_elements(p_linhas) x where x ?| array['Cliente','Telefone/WhatsApp','Telefone','Endereço','E-mail','Complemento/Referência','CPF']) then raise exception '% não pode conter dados de clientes.', p_aba; end if;
  select id into esp from public.espacos where slug = p_loja;
  delete from public.pdv_linhas where espaco_id = esp and aba = p_aba;
  insert into public.pdv_linhas (espaco_id, aba, idx, dados)
    select esp, p_aba, (o - 1)::int, x from jsonb_array_elements(p_linhas) with ordinality as t(x, o);
  insert into public.pdv_sincronizacoes (espaco_id, aba, linhas) values (esp, p_aba, n);
  delete from public.pdv_sincronizacoes where quando < now() - interval '30 days';
  return n;
end $$;

revoke execute on function public.sync_situacao(), public.sync_abrir_registro(), public.sync_registrar(text), public.pdv_sincronizar(text,text,text,jsonb) from public, anon;
grant execute on function public.sync_situacao(), public.sync_abrir_registro() to authenticated;
grant execute on function public.sync_registrar(text), public.pdv_sincronizar(text,text,text,jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Parâmetros das lojas e do grupo (taxas, imposto, rateio, metas de lucro)
--   chave: 'bravus', 'bravinhos' ou 'grupo'. Valores vêm do backup do Wilma.
-- ---------------------------------------------------------------------
create table if not exists public.parametros (
  chave          text primary key check (chave in ('bravus','bravinhos','grupo')),
  dados          jsonb not null default '{}',
  atualizado_por uuid,
  atualizado_em  timestamptz not null default now()
);
alter table public.parametros enable row level security;
drop policy if exists ler on public.parametros;
drop policy if exists alterar on public.parametros;
drop policy if exists inserir on public.parametros;
create policy ler on public.parametros for select to authenticated
  using (public.pode_ler() and (chave = 'grupo' or public.acesso_espaco((select id from public.espacos where slug = chave))));
create policy inserir on public.parametros for insert to authenticated with check (public.e_admin());
create policy alterar on public.parametros for update to authenticated using (public.e_admin()) with check (public.e_admin());
revoke all on public.parametros from anon, public;
grant select, insert, update on public.parametros to authenticated;
grant select on public.parametros to service_role;
drop trigger if exists trg_carimbo on public.parametros;
create trigger trg_carimbo before update on public.parametros for each row execute function public.carimbar();
drop trigger if exists trg_auditoria on public.parametros;
create trigger trg_auditoria after insert or update or delete on public.parametros for each row execute function public.registrar_auditoria('chave');
