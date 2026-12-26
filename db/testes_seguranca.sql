-- =====================================================================
-- BRV360 • Testes de segurança (rode no SQL Editor do Supabase)
-- Simula visitante sem login, usuário sem acesso, leitor e editor restrito
-- a uma área. TUDO é desfeito no final (cada teste roda num bloco que é
-- revertido), então nenhum dado do sistema muda.
-- Resultado: uma linha por teste com OK ou FALHA.
-- Observação: não testa o registro da sincronização (sync_registrar) para não
-- interferir numa janela de registro que esteja aberta.
-- =====================================================================
create temp table if not exists _res (n serial, teste text, resultado text) on commit preserve rows;
truncate _res;

do $$
declare
  adm uuid := (select user_id from public.perfis where papel = 'admin' and ativo order by criado_em limit 1);
  casa uuid := '00000000-0000-4000-8000-0000000000c1';
  bravus uuid := '00000000-0000-4000-8000-0000000000b1';
  n int; t text;
  res text[] := '{}';   -- resultados guardados em variável: sobrevivem ao "desfazer" de cada bloco
begin
  -- ---------- 1) Visitante sem login (anon) ----------
  foreach t in array array['lancamentos','perfis','convites','espacos','auditoria','metas_faturamento','v_lancamentos','pdv_linhas','pdv_sincronizacoes','sync_config','parametros','equipe_dados','patrimonio_itens','patrimonio_historico','orcamentos','faturamento_realizado','objetivos','objetivo_acoes'] loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', t) into n;
      res := res || array['anon lê ' || t, case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n || ' linha(s)' end];
      raise exception using message = '__DESFAZ__';
    exception when others then
      if sqlerrm <> '__DESFAZ__' then res := res || array['anon lê ' || t, 'OK (bloqueado)']; end if;
    end;
  end loop;

  begin
    execute 'set local role anon';
    insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'mes', '2099-01-01', 1);
    res := res || array['anon grava meta', 'FALHA: conseguiu gravar'];
    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['anon grava meta', 'OK (bloqueado)']; end if;
  end;

  begin
    execute 'set local role anon';
    perform public.definir_acesso(adm, 'leitor', false, null);
    res := res || array['anon muda acesso de usuário', 'FALHA: executou'];
    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['anon muda acesso de usuário', 'OK (bloqueado)']; end if;
  end;

  begin
    execute 'set local role anon';
    perform public.pdv_sincronizar('codigo-falso-' || repeat('x', 60), 'bravus', 'Vendas', '[]'::jsonb);
    res := res || array['anon envia vendas com código falso', 'FALHA: aceitou'];
    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['anon envia vendas com código falso', 'OK (bloqueado)']; end if;
  end;

  -- ---------- 2) Usuário logado sem perfil ativo ----------
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.lancamentos;
    res := res || array['sem perfil lê contas', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['sem perfil lê contas', 'OK (bloqueado)']; end if;
  end;

  -- ---------- 3) Editor restrito à Bravus (perfil do admin rebaixado só dentro do teste) ----------
  begin
    update public.perfis set papel = 'editor', espacos = array[bravus] where user_id = adm;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    select count(*) into n from public.lancamentos where espaco_id <> bravus;
    res := res || array['editor Bravus lê contas de outras áreas', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    select count(*) into n from public.metas_faturamento where espaco_id <> bravus;
    res := res || array['editor Bravus lê metas de outras áreas', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    select count(*) into n from public.pdv_linhas where espaco_id <> bravus;
    res := res || array['editor Bravus lê vendas da Bravinhos', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    select count(*) into n from public.equipe_dados;
    res := res || array['editor lê salários da equipe', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    select count(*) into n from public.parametros where chave = 'bravinhos';
    res := res || array['editor Bravus lê parâmetros da Bravinhos', case when n = 0 then 'OK (0 linhas)' else 'FALHA: leu ' || n end];
    begin perform public.sync_abrir_registro();
      res := res || array['editor abre registro da sincronização', 'FALHA: conseguiu'];
    exception when others then res := res || array['editor abre registro da sincronização', 'OK (bloqueado)']; end;
    begin update public.parametros set dados = '{}'::jsonb where chave = 'bravus'; get diagnostics n = row_count;
      res := res || array['editor altera parâmetros', case when n = 0 then 'OK (bloqueado)' else 'FALHA: alterou' end];
    exception when others then res := res || array['editor altera parâmetros', 'OK (bloqueado)']; end;

    begin update public.perfis set espacos = null where user_id = adm; get diagnostics n = row_count;
      res := res || array['editor libera todas as áreas para si', case when n = 0 then 'OK (bloqueado)' else 'FALHA: conseguiu' end];
    exception when others then res := res || array['editor libera todas as áreas para si', 'OK (bloqueado)']; end;

    begin update public.perfis set papel = 'admin' where user_id = adm; get diagnostics n = row_count;
      res := res || array['editor vira administrador', case when n = 0 then 'OK (bloqueado)' else 'FALHA: conseguiu' end];
    exception when others then res := res || array['editor vira administrador', 'OK (bloqueado)']; end;

    begin perform public.definir_acesso(adm, 'admin', true, null);
      res := res || array['editor usa função de administrador', 'FALHA: conseguiu'];
    exception when others then res := res || array['editor usa função de administrador', 'OK (bloqueado)']; end;

    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (casa, 'mes', '2099-01-01', 100);
      res := res || array['editor Bravus grava meta na Casa', 'FALHA: conseguiu'];
    exception when others then res := res || array['editor Bravus grava meta na Casa', 'OK (bloqueado)']; end;

    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'mes', '2099-01-01', 100);
      res := res || array['editor Bravus grava meta na Bravus', 'OK (permitido, como deve)'];
    exception when others then res := res || array['editor Bravus grava meta na Bravus', 'FALHA: ' || left(sqlerrm, 80)]; end;

    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'trimestre', '2099-02-01', 100);
      res := res || array['trimestre começando em fevereiro', 'FALHA: aceitou'];
    exception when others then res := res || array['trimestre começando em fevereiro', 'OK (recusado)']; end;

    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'mes', '2099-03-01', -50);
      res := res || array['meta negativa', 'FALHA: aceitou'];
    exception when others then res := res || array['meta negativa', 'OK (recusada)']; end;

    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'mes', '2099-01-01', 200);
      res := res || array['meta duplicada no mesmo mês', 'FALHA: aceitou'];
    exception when others then res := res || array['meta duplicada no mesmo mês', 'OK (recusada)']; end;

    delete from public.metas_faturamento where espaco_id = bravus and periodo_inicio = '2099-01-01';
    get diagnostics n = row_count;
    res := res || array['editor apaga meta definitivamente', case when n = 0 then 'OK (só administrador apaga)' else 'FALHA: apagou' end];

    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['bloco do editor', 'ERRO no teste: ' || sqlerrm]; end if;
  end;

  -- ---------- 4) Leitor ----------
  begin
    update public.perfis set papel = 'leitor', espacos = null where user_id = adm;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin insert into public.metas_faturamento (espaco_id, horizonte, periodo_inicio, valor) values (bravus, 'mes', '2099-05-01', 100);
      res := res || array['leitor grava meta', 'FALHA: conseguiu'];
    exception when others then res := res || array['leitor grava meta', 'OK (bloqueado)']; end;
    begin insert into public.orcamentos (espaco_id, categoria_id, valor_mensal, inicio)
      select espaco_id, id, 100, '2099-05-01' from public.cadastros where tipo = 'categoria' and espaco_id = bravus limit 1;
      res := res || array['leitor grava orçamento', case when found then 'FALHA: conseguiu' else 'OK (sem categoria para testar)' end];
    exception when others then res := res || array['leitor grava orçamento', 'OK (bloqueado)']; end;
    raise exception using message = '__DESFAZ__';
  exception when others then
    if sqlerrm <> '__DESFAZ__' then res := res || array['bloco do leitor', 'ERRO no teste: ' || sqlerrm]; end if;
  end;

  for n in 1 .. coalesce(array_length(res, 1), 0) / 2 loop
    insert into _res(teste, resultado) values (res[2*n-1], res[2*n]);
  end loop;
end $$;

-- confere que nada ficou para trás
insert into _res(teste, resultado)
select 'dados de teste removidos', case when count(*) = 0 then 'OK' else 'FALHA: ' || count(*) || ' sobrando' end
from public.metas_faturamento where periodo_inicio >= '2099-01-01';
insert into _res(teste, resultado)
select 'perfis intactos', case when count(*) filter (where papel = 'admin' and ativo) >= 1 then 'OK' else 'FALHA' end from public.perfis;

select n, teste, resultado from _res order by n;
