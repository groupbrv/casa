/* BRV360 • Pagamento da equipe (trazido do Wilma): Fechamento do mês, Equipe e metas, Fichas, Regras e tabelas.
   Cálculos no MOTOR (código do Wilma + comissão por loja em tools/motor_brv360.js). Só administradores. */
const EQ_NOME = { bravus: 'Bravus', bravinhos: 'Bravinhos' };
const EQ_COR = { bravus: 'var(--chart)', bravinhos: '#E8A23B' };
const EQ_ABAS = [['fech', 'Fechamento do mês'], ['eq', 'Equipe e metas'], ['fic', 'Fichas'], ['reg', 'Regras e tabelas']];
const pctBr = (n, c = 1) => (Math.round(n * 10 ** c) / 10 ** c).toLocaleString('pt-BR') + '%';
const pctS = n => String(n).replace('.', ',') + '%';
const eqComp = () => S.ui.eqm || mesKey(S.hoje);
const eqPorLoja = comp => comp >= '2026-12';
const dotLoja = c => '<i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + (EQ_COR[c] || 'var(--muted)') + ';margin-right:4px"></i>';
const centsInp = c => c ? valorInput(c / 100) : '';
function eqF(comp) { return MOTOR.equipe(comp || eqComp()); }
async function eqSalvar(r, okMsg) { // grava o que o motor alterou e recarrega
  if (r.resultado && r.resultado.ok === false) throw new Error((r.resultado.errors || ['Não foi possível salvar.']).join(' '));
  busy(true);
  try { await vdSalvarEquipe(r.alteradas); await vdCarregar(true); render(); if (okMsg) toast(okMsg); }
  finally { busy(false); }
}
async function eqAcaoModal(nome, args, okMsg, errEl) {
  try { await eqSalvar(MOTOR.acao(nome, args), okMsg); fecharModal(); return true; }
  catch (e) { if (errEl) errEl.textContent = e.message; else toast(e.message, true); return false; }
}

PAGES.equipe = {
  html() {
    const comp = eqComp();
    const aba = EQ_ABAS.some(a => a[0] === rota().sub) ? rota().sub : 'fech';
    const base = pageHead('Pagamento da equipe', mesTitulo(comp));
    if (!eAdmin()) return base + '<div class="tbl-wrap"><div class="empty"><b>Acesso restrito</b>Salários, fichas e pagamentos da equipe são visíveis só para administradores.</div></div>';
    if (VD.erro) return base + '<div class="tbl-wrap"><div class="empty"><b>Não foi possível carregar</b>' + esc(VD.erro) + '</div></div>';
    if (!VD.ok) return base + '<div class="tbl-wrap"><div class="empty"><b>Carregando…</b></div></div>';
    if (!VD.eq.some(r => r.chave === 'equipe')) return base + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>A equipe ainda não foi importada para o BRV360.</div></div>';
    let F; try { F = eqF(comp); } catch (e) { return base + '<div class="tbl-wrap"><div class="empty"><b>Não foi possível calcular</b>' + esc(e.message) + '</div></div>'; }
    const st = F.fechado ? '<span class="pill p-paga"><i></i>Fechado em ' + new Date(F.fechado.em).toLocaleDateString('pt-BR') + (F.fechado.por ? ' por ' + esc(F.fechado.por) : '') + '</span>' : '<span class="pill p-hoje"><i></i>Aberto: os números mudam com as vendas</span>';
    let acts = '';
    if (aba === 'fech') { if (!F.fechado && F.linhas.length) acts = '<button class="btn pri" data-a="eqFechar">Fechar o mês</button>'; else if (F.fechado && !F.linhas.some(l => l.pago)) acts = '<button class="btn" data-a="eqReabrir">Reabrir o mês</button>'; }
    const nav = '<div class="mesnav"><button data-a="eqMes" data-v="-1" aria-label="Mês anterior">‹</button><span>' + mesTitulo(comp) + '</span><button data-a="eqMes" data-v="1"' + (comp >= mesKey(S.hoje) ? ' disabled' : '') + ' aria-label="Próximo mês">›</button></div>';
    const head = pageHead('Pagamento da equipe', mesTitulo(comp) + ' · ' + (eqPorLoja(comp) ? 'comissão pela regra do PDV de cada loja' : 'regra do Wilma (meta única, duas lojas somadas)'), acts);
    const tabs = '<div class="tabs">' + EQ_ABAS.map(([k, t]) => '<a href="#/equipe/' + k + '" class="' + (k === aba ? 'on' : '') + '">' + t + '</a>').join('') + '</div>';
    const filtros = '<div class="filters"><span class="lbl">Mês</span>' + nav + st + '</div>';
    const erros = F.erros.length ? '<div class="fat-aviso" style="margin-bottom:12px">Não consegui ler: ' + esc(F.erros.join(' · ')) + '</div>' : '';
    const corpo = aba === 'eq' ? eqCadastro(F) : aba === 'fic' ? eqFichas(F) : aba === 'reg' ? eqRegrasTab(F) : eqFechamento(F);
    return head + filtros + tabs + erros + corpo;
  },
  mount() { if (!VD.ok && !VD.carregando && !VD.erro) vdCarregar().then(() => { if (rota().pg === 'equipe') render(); }); }
};

/* ---------- Fechamento do mês ---------- */
function eqFechamento(F) {
  if (!F.equipe.length) return '<div class="tbl-wrap"><div class="empty"><b>Cadastre a equipe para começar</b>Use a aba Equipe e metas.</div></div>';
  if (!F.linhas.length) return '<div class="tbl-wrap"><div class="empty"><b>Ninguém da equipe trabalhou em ' + esc(mesLabel(F.comp)) + '</b>Confira as datas de admissão em Equipe e metas.</div></div>';
  const T = F.tot, falta = T.aPagar - T.pago;
  let h = '<div class="card" style="background:var(--navy);color:#fff;margin-bottom:16px"><h3 style="color:#fff;margin:0">Total a pagar em ' + esc(mesLabel(F.comp)) + '</h3><div style="opacity:.75;font-size:13px">Já descontados adiantamentos, INSS e IRRF</div>' +
    '<div class="num" style="font-size:38px;font-weight:800;margin:10px 0 14px">' + Rc(T.aPagar) + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">' +
    [['Comissões', T.comissao], ['Adiantamentos já pagos', T.adiant], ['INSS + IRRF retidos', T.inss + T.irrf], F.fechado ? ['Falta pagar', falta] : ['FGTS da empresa', T.fgts]].map(([l, v]) => '<div><div style="opacity:.75;font-size:12.5px">' + l + '</div><div class="num" style="font-size:18px;font-weight:700">' + Rc(v) + '</div></div>').join('') + '</div>' +
    (F.mesEmAndamento && !F.fechado ? '<div style="margin-top:14px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.08);font-size:13px">O mês ainda está em andamento: comissão e totais vão mudar até o último dia. Feche o mês depois do último dia de vendas para congelar os valores.</div>' : '') + '</div>';
  if (eqPorLoja(F.comp)) h += eqResumoLojas(F);
  h += F.linhas.map(l => eqCard(F, l)).join('');
  if (F.outras && F.outras.length) h += '<div class="card" style="margin-top:16px"><h3>Vendas que não entram em comissão</h3><p class="muted" style="margin:-6px 0 10px;font-size:12.5px">Vendas de quem não está na equipe ou não foi ligado ao vendedor da loja em Equipe e metas.</p>' +
    F.outras.map(o => '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>' + dotLoja(o.loja) + esc(o.nome) + ' <span class="muted">· ' + EQ_NOME[o.loja] + ' · ' + o.vendas + ' venda(s)</span></span><b class="num">' + Rc(o.base) + '</b></div>').join('') + '</div>';
  h += '<p class="muted" style="font-size:12.5px;margin-top:14px">Base da comissão: o que cada pessoa vendeu como vendedora responsável — valor pago na hora (já com desconto), fiado só quando é pago, menos trocas e devoluções do mês. ' +
    (eqPorLoja(F.comp) ? 'Desde dezembro de 2026, em cada loja, o faturamento total da loja destrava a faixa da regra de comissão do PDV e o % incide só sobre a base elegível de cada pessoa. ' : '') +
    'INSS e IRRF pelas tabelas oficiais de 2026; FGTS (8%) é pago pela empresa e não sai do salário. O pagamento ainda não gera lançamento em Contas.</p>';
  return h;
}
function eqResumoLojas(F) {
  const visto = {};
  F.linhas.forEach(l => (l.porLoja || []).forEach(p => { if (p.fatLoja !== undefined && (!visto[p.loja] || p.regra)) visto[p.loja] = p; }));
  return '<div class="alertas" style="margin-bottom:16px">' + LOJAS_PDV.map(c => { const p = visto[c];
    if (!p) return '<div class="al al-info"><b>' + EQ_NOME[c] + '</b>: ninguém da equipe ligado a esta loja.</div>';
    if (!p.regra) return '<div class="al al-warn"><b>' + EQ_NOME[c] + '</b>: faturamento do mês ' + Rc0(p.fatLoja) + ' · sem regra de comissão vigente no PDV da loja.</div>';
    return '<div class="al ' + (p.pct > 0 ? 'al-good' : 'al-crit') + '"><b>' + EQ_NOME[c] + '</b>: a loja faturou ' + Rc0(p.fatLoja) + ' no mês e destravou a <b>' + esc(p.faixaTxt) + '</b>' +
      (p.proxFaixa ? ' · faltam ' + Rc0(p.proxFaixa.falta) + ' de faturamento da loja para ' + pctS(p.proxFaixa.pct) : p.maxima ? ' · faixa máxima' : '') + '</div>'; }).join('') + '</div>';
}
const eqLn = (sinal, rot, det, v, cls) => '<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0;' + (cls === 'sub' ? 'border-top:1px solid var(--line);font-weight:600' : cls === 'tot' ? 'border-top:2px solid var(--navy);font-weight:800;font-size:15px' : '') + '"><span>' + (sinal ? '<b style="display:inline-block;width:14px;color:' + (sinal === '−' ? 'var(--crit)' : 'var(--good)') + '">' + sinal + '</b> ' : '') + rot + (det ? ' <span class="muted" style="font-size:12.5px">' + det + '</span>' : '') + '</span><span class="num">' + Rc(sinal ? Math.abs(v) : v) + '</span></div>';
function eqBarra(ating, faixas, pctOk) {
  const top = Math.max(130, Math.min(200, ating + 10)); const w = p => Math.max(0, Math.min(100, p / top * 100));
  return '<div style="position:relative;height:10px;border-radius:6px;background:var(--line);margin:8px 0 22px"><i style="position:absolute;left:0;top:0;bottom:0;border-radius:6px;width:' + w(ating) + '%;background:' + (pctOk ? 'var(--good)' : 'var(--warn)') + '"></i>' +
    faixas.filter(f => f.de > 0).map(f => '<span style="position:absolute;left:' + w(f.de) + '%;top:-3px;height:16px;border-left:2px solid var(--navy)"><span style="position:absolute;top:16px;left:-20px;font-size:10.5px;white-space:nowrap" class="muted">' + f.de + '%→' + pctS(f.pct) + '</span></span>').join('') + '</div>';
}
function eqCard(F, l) {
  const aberto = !F.fechado; const ficha = (F.fichas || {})[l.id] || {};
  const pag = l.pago ? '<span class="pill p-paga"><i></i>Pago em ' + ddmmaa(l.pago.data) + ' · ' + esc(l.pago.forma) + '</span>' : F.fechado ? '<span class="pill p-atrasada"><i></i>Falta pagar</span>' : '<span class="pill" style="background:var(--line)">Prévia</span>';
  let h = '<div class="card" style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h3 style="margin:0">' + esc(l.nome) + '</h3><div class="muted" style="font-size:12.5px">' + esc(l.cargo || '') + (l.loja ? ' · ' + dotLoja(l.loja) + EQ_NOME[l.loja] : '') + (l.desligamento ? ' · saiu em ' + ddmmaa(l.desligamento) : '') + (l.dias < 30 ? ' · ' + l.dias + ' de 30 dias' : '') + '</div><div style="margin-top:6px">' + pag + '</div></div>' +
    '<div style="text-align:right"><div class="muted" style="font-size:12.5px">A pagar</div><div class="num" style="font-size:26px;font-weight:800">' + Rc(l.aPagar) + '</div></div></div>';
  // meta e comissão
  h += '<div style="margin:14px 0;padding:12px;border-radius:10px;background:var(--bg)">';
  if (!l.comissiona) h += '<div class="muted">Não recebe comissão (configurado em Equipe e metas).</div>';
  else if (l.regraPdv) {
    if (!l.porLoja.length) h += '<div class="fat-aviso">Não está ligada a nenhum vendedor das lojas. Ligue em Equipe e metas.</div>';
    l.porLoja.forEach(p => {
      h += '<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px"><b>' + dotLoja(p.loja) + EQ_NOME[p.loja] + '</b><span class="muted" style="font-size:12.5px">loja faturou ' + Rc0(p.fatLoja) + ' → ' + esc(p.faixaTxt) + '</span></div>' +
        '<div style="font-size:13px;margin-top:4px">Base elegível: <b class="num">' + Rc(Math.max(0, p.base)) + '</b> <span class="muted">(vendido e pago na hora ' + Rc(p.vendido) + (p.fiadoRecebido ? ' + fiado recebido ' + Rc(p.fiadoRecebido) : '') + (p.devolucoes ? ' − trocas/devoluções ' + Rc(p.devolucoes) : '') + ')</span></div>' +
        '<div style="font-size:13px">' + (!p.regra ? '<span style="color:var(--warn)">Sem regra de comissão vigente no PDV desta loja.</span>' : p.pct > 0 ? pctS(p.pct) + ' × ' + Rc(Math.max(0, p.base)) + ' = <b>' + Rc(p.comissao) + '</b>' : 'Faixa sem comissão: a loja ainda não destravou a primeira faixa paga.') +
        (aberto && p.proxFaixa ? ' <span class="muted">· faltam ' + Rc0(p.proxFaixa.falta) + ' de faturamento da loja para ' + pctS(p.proxFaixa.pct) + '</span>' : '') + '</div></div>'; });
    h += '<div class="muted" style="font-size:12px">Fiado ainda a receber não entra; entra no mês em que for pago.</div>';
  } else if (l.regraPorLoja) {
    if (!l.porLoja.length) h += '<div class="fat-aviso">Não está ligada a nenhum vendedor das lojas. Ligue em Equipe e metas.</div>';
    l.porLoja.forEach(p => { const R = (F.regras.lojas || {})[p.loja] || { faixas: F.regras.faixas };
      h += '<div style="margin-bottom:6px"><div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px"><div><b>' + dotLoja(p.loja) + EQ_NOME[p.loja] + '</b> ' + (p.meta ? '<b class="num" style="font-size:17px">' + pctBr(p.ating) + '</b> <span class="muted">da meta</span>' : '<span style="color:var(--warn)">sem meta neste mês</span>') + '</div><div class="muted num" style="font-size:12.5px">vendeu ' + Rc(p.base) + (p.meta ? ' de ' + Rc(p.meta) : '') + '</div></div>' +
        (p.meta ? eqBarra(p.ating, R.faixas, p.pct > 0) : '') +
        '<div style="font-size:13px">' + (!p.liberado ? '<span style="color:var(--crit)">Loja abaixo do faturamento mínimo (' + Rc0(p.fatLoja) + ' de ' + Rc0(p.minimo) + '): comissão bloqueada.</span>' : !p.meta ? 'Sem meta definida: comissão zerada nesta loja. Defina em Equipe e metas.' : p.pct > 0 ? 'Comissão de <b>' + pctS(p.pct) + '</b> sobre ' + Rc(p.base) + ' = <b>' + Rc(p.comissao) + '</b>' : 'Ainda sem comissão (abaixo da primeira faixa).') +
        (aberto && p.liberado && p.proxFaixa ? ' <span class="muted">· faltam ' + Rc(p.proxFaixa.falta) + ' para ' + p.proxFaixa.de + '% da meta (' + pctS(p.proxFaixa.pct) + ')</span>' : '') + '</div></div>'; });
  } else if (!l.meta) h += '<div class="fat-aviso">Sem meta definida para ' + esc(mesLabel(F.comp)) + ': a comissão fica zerada.</div>';
  else h += '<div><b class="num" style="font-size:17px">' + pctBr(l.ating) + '</b> <span class="muted">da meta · vendeu ' + Rc(l.base) + ' de ' + Rc(l.meta) + ' (duas lojas)</span></div>' + eqBarra(l.ating, F.regras.faixas, l.pctCom > 0) +
    '<div style="font-size:13px">' + (l.pctCom > 0 ? 'Comissão de <b>' + pctS(l.pctCom) + '</b> sobre ' + Rc(l.base) + ' = <b>' + Rc(l.comissao) + '</b>' : 'Sem comissão (abaixo da primeira faixa).') + '</div>' +
    '<div style="margin-top:6px">' + l.porLoja.map(p => '<span class="pill" style="background:var(--line);margin-right:6px">' + dotLoja(p.loja) + EQ_NOME[p.loja] + ' <b class="num">' + Rc(p.base) + '</b></span>').join('') + '</div>';
  h += '</div>';
  // a conta
  h += eqLn('+', 'Salário', l.dias < 30 ? '(' + l.dias + ' de 30 dias)' : '', l.salarioMes);
  if (l.descFaltas) h += eqLn('−', 'Faltas', '(' + [l.faltas ? String(l.faltas).replace('.', ',') + ' dia(s)' : '', l.dsr ? String(l.dsr).replace('.', ',') + ' DSR' : ''].filter(Boolean).join(' + ') + ')', -l.descFaltas);
  if (l.regraPorLoja) l.porLoja.filter(p => p.comissao).forEach(p => { h += eqLn('+', 'Comissão ' + EQ_NOME[p.loja], '(' + pctS(p.pct) + ' de ' + Rc(Math.max(0, p.base)) + ')', p.comissao); });
  else if (l.comissao) h += eqLn('+', 'Comissão', '(' + pctS(l.pctCom) + ' de ' + Rc(l.base) + ')', l.comissao);
  const del = (it) => aberto ? ' <button class="btn xs ghost" style="color:var(--crit)" data-a="eqDel" data-id="' + esc(l.id) + '" data-item="' + esc(it.id) + '">remover</button>' : '';
  l.bonus.forEach(b => { h += eqLn('+', 'Bônus: ' + esc(b.motivo) + del(b), ddmmaa(b.data), b.valor); });
  h += eqLn('', 'Salário bruto', '', l.bruto, 'sub');
  h += eqLn('−', 'INSS', l.inssManual ? '(corrigido à mão; tabela daria ' + Rc(l.inssCalc) + ')' : '(tabela 2026)', -l.inss);
  h += eqLn('−', 'IRRF', l.irrfManual ? '(corrigido à mão)' : l.irrf ? '' : '(isento)', -l.irrf);
  l.adiant.forEach(a => { h += eqLn('−', 'Adiantamento: ' + esc(a.motivo) + del(a), ddmmaa(a.data), -a.valor); });
  l.outros.forEach(o => { h += eqLn('−', 'Desconto: ' + esc(o.motivo) + del(o), ddmmaa(o.data), -o.valor); });
  h += eqLn('', 'Total a pagar', '', l.aPagar, 'tot');
  h += '<div class="muted" style="font-size:12.5px;margin-top:6px">FGTS a recolher pela empresa: ' + Rc(l.fgts) + ' (não sai do salário)' + (ficha.pix ? ' · Pix: ' + esc(ficha.pix) : '') + '</div>';
  // vendas detalhadas
  const linhas = []; l.porLoja.forEach(p => (p.linhas || []).forEach(x => linhas.push({ loja: p.loja, t: x[0], no: x[1], tipo: x[2], v: x[3], cli: x[4] })));
  if (linhas.length) {
    linhas.sort((a, b) => a.t - b.t);
    h += '<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">Ver o que formou a base da comissão (' + linhas.length + ' lançamento' + (linhas.length === 1 ? '' : 's') + ')</summary><div class="tbl-wrap" style="margin-top:8px;box-shadow:none"><table class="tbl static"><thead><tr><th>Data</th><th>Loja</th><th>Venda</th><th>Tipo</th><th class="r">Valor</th></tr></thead><tbody>' +
      linhas.map(x => { const d = new Date(x.t); return '<tr><td>' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '</td><td>' + dotLoja(x.loja) + EQ_NOME[x.loja] + '</td><td>' + esc(x.no) + '</td><td>' + esc(x.tipo) + '</td><td class="r num" style="' + (x.v < 0 ? 'color:var(--crit)' : '') + '">' + Rc(x.v) + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
  }
  // ações
  h += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">';
  if (aberto) h += '<button class="btn sm" data-a="eqItem" data-t="adiant" data-id="' + esc(l.id) + '">+ Adiantamento</button><button class="btn sm" data-a="eqItem" data-t="+" data-id="' + esc(l.id) + '">+ Bônus</button><button class="btn sm" data-a="eqItem" data-t="-" data-id="' + esc(l.id) + '">+ Desconto</button><button class="btn sm ghost" data-a="eqAjuste" data-id="' + esc(l.id) + '">' + (l.regraPdv ? 'Faltas e impostos' : 'Faltas, metas e impostos') + '</button>';
  else if (!l.pago) h += '<button class="btn sm good" data-a="eqPago" data-id="' + esc(l.id) + '">Marcar como pago</button>';
  else h += '<button class="btn sm ghost" data-a="eqDespago" data-id="' + esc(l.id) + '">Desfazer pagamento</button>';
  return h + '</div></div>';
}
function eqItem(id, tipo) {
  const F = eqF(); const l = F.linhas.find(x => x.id === id); if (!l) return;
  const t = tipo === 'adiant' ? 'Adiantamento' : tipo === '+' ? 'Bônus' : 'Desconto';
  const ph = tipo === 'adiant' ? 'Ex.: vale do dia 20' : tipo === '+' ? 'Ex.: prêmio da campanha' : 'Ex.: compra na loja descontada do salário';
  abrirModal(t + ' · ' + esc(l.nome), '<form id="fIt"><div class="grid2"><div class="field"><label>Valor (R$)</label><input class="inp num" id="iV" inputmode="decimal" required placeholder="0,00"></div><div class="field"><label>Data</label><input class="inp" type="date" id="iD" value="' + S.hoje + '"></div></div>' +
    '<div class="field"><label>Motivo</label><input class="inp" id="iM" maxlength="80" required placeholder="' + ph + '"></div>' +
    (tipo === '+' ? '<p class="muted" style="font-size:12.5px">O bônus entra no salário bruto (soma no INSS e IRRF).</p>' : tipo === '-' ? '<p class="muted" style="font-size:12.5px">Desconto direto no valor a pagar (não muda INSS nem IRRF).</p>' : '') +
    '<div class="err" id="iErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Lançar</button></div></form>', {
    classe: 'sm', onMount: el => { $('#fIt', el).onsubmit = e => { e.preventDefault(); eqAcaoModal('addFolhaItem', [F.comp, id, tipo, { valor: $('#iV').value, data: $('#iD').value, motivo: $('#iM').value }], t + ' lançado.', $('#iErr')); }; }
  });
}
function eqAjuste(id) {
  const F = eqF(); const l = F.linhas.find(x => x.id === id); if (!l) return;
  const porLoja = l.regraPorLoja; const semMeta = !!l.regraPdv;
  abrirModal((semMeta ? 'Faltas e impostos · ' : 'Faltas, metas e impostos · ') + esc(l.nome), '<form id="fAj"><div class="grid2"><div class="field"><label>Faltas no mês (dias)</label><input class="inp num" id="aF" inputmode="decimal" value="' + (l.faltas || '') + '" placeholder="0"></div>' +
    '<div class="field"><label>DSR perdido (dias)</label><input class="inp num" id="aD" inputmode="decimal" value="' + (l.dsr || '') + '" placeholder="0"><small class="muted">Um por semana com falta sem justificativa</small></div></div>' +
    (semMeta ? '' : porLoja ? '<div class="grid2">' + LOJAS_PDV.map(c => { const p = l.porLoja.find(x => x.loja === c); return '<div class="field"><label>Meta de ' + esc(mesLabel(F.comp)) + ' na ' + EQ_NOME[c] + ' (R$)</label><input class="inp num" data-meta="' + c + '" inputmode="decimal" value="' + (p && p.meta ? centsInp(p.meta) : '') + '" placeholder="' + (p ? 'sem meta' : 'não vende nesta loja') + '"></div>'; }).join('') + '</div><small class="muted">Em branco = meta padrão do cadastro.</small>'
      : '<div class="field"><label>Meta de ' + esc(mesLabel(F.comp)) + ' (R$)</label><input class="inp num" id="aM" inputmode="decimal" value="' + centsInp(l.meta) + '"><small class="muted">Em branco = meta padrão do cadastro</small></div>') +
    '<div class="grid2" style="margin-top:8px"><div class="field"><label>INSS (R$)</label><input class="inp num" id="aI" inputmode="decimal" value="' + (l.inssManual ? centsInp(l.inss) : '') + '" placeholder="' + centsInp(l.inssCalc) + ' (tabela)"></div>' +
    '<div class="field"><label>IRRF (R$)</label><input class="inp num" id="aR" inputmode="decimal" value="' + (l.irrfManual ? centsInp(l.irrf) : '') + '" placeholder="' + (l.irrfCalc ? centsInp(l.irrfCalc) : '0,00') + ' (tabela)"></div></div>' +
    '<p class="muted" style="font-size:12.5px">INSS e IRRF: deixe em branco para usar a tabela. Preencha só se a contabilidade informar outro valor.</p><div class="err" id="aErr"></div>' +
    '<div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Salvar</button></div></form>', {
    classe: 'sm', onMount: el => { $('#fAj', el).onsubmit = async e => { e.preventDefault();
      const d = { faltas: $('#aF').value, dsr: $('#aD').value, inss: $('#aI').value, irrf: $('#aR').value };
      if (!porLoja && !semMeta) d.meta = $('#aM').value;
      try {
        const r1 = MOTOR.acao('saveFolhaLanc', [F.comp, id, d]);
        if (r1.resultado && r1.resultado.ok === false) throw new Error(r1.resultado.errors.join(' '));
        const alt = Object.assign({}, r1.alteradas);
        if (porLoja && !semMeta) { const metas = {}; $$('[data-meta]', el).forEach(i => { metas[i.dataset.meta] = i.value; });
          const r2 = MOTOR.acao('saveFolhaMetas', [F.comp, id, metas]); if (r2.resultado && r2.resultado.ok === false) throw new Error(r2.resultado.errors.join(' ')); Object.assign(alt, r2.alteradas); }
        await eqSalvar({ resultado: { ok: true }, alteradas: alt }, 'Salvo.'); fecharModal();
      } catch (err) { $('#aErr').textContent = err.message; } }; }
  });
}
function eqPagoModal(id) {
  const F = eqF(); const l = F.linhas.find(x => x.id === id); if (!l) return; const fx = (F.fichas || {})[id] || {};
  const pix = fx.pix ? '<div class="card" style="padding:12px 14px;margin-bottom:14px;box-shadow:none;background:var(--bg)"><div class="muted" style="font-size:12.5px">Pagar no Pix' + (fx.pixTipo ? ' (' + esc(fx.pixTipo) + ')' : '') + (fx.nomeCompleto ? ' · ' + esc(fx.nomeCompleto) : '') + '</div><div style="display:flex;justify-content:space-between;gap:8px;margin-top:4px"><b style="word-break:break-all">' + esc(fx.pix) + '</b><button type="button" class="btn sm" data-a="eqCopiaPix" data-v="' + esc(fx.pix) + '">Copiar</button></div></div>' : '<p class="fat-aviso">Sem chave Pix na ficha de ' + esc(l.nome) + '. Dá para preencher em Fichas.</p>';
  abrirModal('Pagamento · ' + esc(l.nome), '<form id="fPg"><p style="margin:0 0 12px">Valor: <b class="num">' + Rc(l.aPagar) + '</b></p>' + pix + '<div class="grid2"><div class="field"><label>Data do pagamento</label><input class="inp" id="pgD" type="date" value="' + S.hoje + '" required></div><div class="field"><label>Forma</label><select class="inp" id="pgF"><option>Pix</option><option>Transferência</option><option>Dinheiro</option></select></div></div><div class="err" id="pgErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn good">Marcar como pago</button></div></form>', {
    classe: 'sm', onMount: m => { $('#fPg', m).onsubmit = e => { e.preventDefault(); eqAcaoModal('marcarPago', [F.comp, id, { data: $('#pgD').value, forma: $('#pgF').value }], 'Pagamento registrado.', $('#pgErr')); }; }
  });
}

/* ---------- Equipe e metas ---------- */
function eqVendNome(F, code, user) { const u = ((F.usuariosLoja || {})[code] || []).find(x => x.user === user); return user ? esc(u ? u.nome : user) + ' <span class="muted" style="font-size:12px">(' + esc(user) + ')</span>' : '<span class="muted">não liga</span>'; }
function eqMetaPadrao(e, c) { return e.metas && e.metas[c] != null ? e.metas[c] : c === e.loja ? e.meta || 0 : 0; }
function eqCadastro(F) {
  const porLoja = eqPorLoja(F.comp); const semMeta = porLoja;
  let h = '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h3 style="margin:0">Equipe</h3><button class="btn sm pri" data-a="eqNovo">+ Funcionário</button></div>';
  if (!F.equipe.length) h += '<div class="empty">Ninguém cadastrado ainda.</div>';
  else h += '<div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Nome</th><th>Loja</th><th class="r">Salário</th>' +
    (semMeta ? '' : '<th class="r">Meta padrão</th><th class="r">Meta de ' + esc(mesLabel(F.comp)) + '</th>') +
    '<th>Vendedor na Bravus</th><th>Vendedor na Bravinhos</th><th>Situação</th><th></th></tr></thead><tbody>' +
    F.equipe.map(e => {
      const lin = F.linhas.find(l => l.id === e.id);
      const sit = e.desligamento ? 'Saiu em ' + ddmmaa(e.desligamento) : e.ativo === false ? 'Inativo' : 'Ativo';
      const mesCel = (c) => { const p = lin && (lin.porLoja || []).find(x => x.loja === c); const v = p ? p.meta : null;
        if (F.fechado || !lin || !p) return '<td class="r num">' + (v ? Rc0(v) : '—') + '</td>';
        return '<td class="r"><input class="inp num" style="width:110px;text-align:right" data-metames="' + esc(e.id) + '" data-loja="' + c + '" inputmode="decimal" value="' + (v ? centsInp(v) : '') + '" placeholder="usar padrão"></td>'; };
      return '<tr><td class="desc"><b>' + esc(e.nome) + '</b><small>' + esc(e.cargo || '') + (e.comissiona ? '' : ' · sem comissão') + '</small></td><td>' + (e.loja ? dotLoja(e.loja) + EQ_NOME[e.loja] : '—') + '</td><td class="r num">' + Rc(e.salario) + '</td>' +
        (semMeta ? '' : '<td class="r num">' + (e.meta ? Rc0(e.meta) : '—') + '</td><td class="r num">' + (lin && lin.meta ? Rc0(lin.meta) : '—') + '</td>') +
        '<td>' + eqVendNome(F, 'bravus', (e.vend || {}).bravus) + '</td><td>' + eqVendNome(F, 'bravinhos', (e.vend || {}).bravinhos) + '</td><td>' + sit + '</td><td class="acts"><button class="btn xs" data-a="eqEditar" data-id="' + esc(e.id) + '">Editar</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  return h + '<p class="muted" style="font-size:12.5px;margin-top:10px">' + (semMeta ? 'Desde dezembro de 2026 a comissão não usa meta individual: a faixa é destravada pelo faturamento da loja, conforme a regra do PDV.' : 'A meta do mês vale só para ' + esc(mesLabel(F.comp)) + '; em branco, usa a meta padrão.') + ' O vendedor de cada loja é o usuário que aparece como vendedor responsável nas vendas — é por ele que o sistema soma as vendas da pessoa em cada loja.</p></div>';
}
function eqEmpModal(e) {
  const F = eqF(); const novo = !e;
  e = e || { nome: '', cargo: 'Vendedora', loja: '', salario: null, metas: {}, admissao: '', desligamento: '', dependentes: 0, comissiona: true, ativo: true, vend: {} };
  const opt = c => { const us = (F.usuariosLoja || {})[c] || []; const cur = (e.vend || {})[c] || '';
    return '<select class="inp" id="eV_' + c + '"><option value="">Não vende nesta loja</option>' + us.map(u => '<option value="' + esc(u.user) + '"' + (u.user === cur ? ' selected' : '') + '>' + esc(u.nome) + ' (' + esc(u.user) + ')' + (u.ativo ? '' : ' — inativo') + '</option>').join('') + (cur && !us.some(u => u.user === cur) ? '<option selected value="' + esc(cur) + '">' + esc(cur) + '</option>' : '') + '</select>'; };
  abrirModal(novo ? 'Novo funcionário' : 'Editar ' + esc(e.nome), '<form id="fEm"><div class="grid2">' +
    '<div class="field"><label>Nome</label><input class="inp" id="eN" maxlength="40" required value="' + esc(e.nome) + '"></div><div class="field"><label>Cargo</label><input class="inp" id="eC" maxlength="30" value="' + esc(e.cargo || '') + '"></div>' +
    '<div class="field"><label>Loja onde trabalha</label><select class="inp" id="eL"><option value="">—</option>' + LOJAS_PDV.map(c => '<option value="' + c + '"' + (e.loja === c ? ' selected' : '') + '>' + EQ_NOME[c] + '</option>').join('') + '</select></div>' +
    '<div class="field"><label>Salário na carteira (R$)</label><input class="inp num" id="eS" inputmode="decimal" required value="' + centsInp(e.salario) + '"></div>' +

    '<div class="field"><label>Vendedor na Bravus</label>' + opt('bravus') + '</div><div class="field"><label>Vendedor na Bravinhos</label>' + opt('bravinhos') + '</div>' +
    '<div class="field"><label>Recebe comissão?</label><select class="inp" id="eCo"><option value="1"' + (e.comissiona ? ' selected' : '') + '>Sim</option><option value="0"' + (!e.comissiona ? ' selected' : '') + '>Não</option></select></div>' +
    '<div class="field"><label>Dependentes para o IRRF</label><input class="inp num" id="eDp" inputmode="numeric" value="' + (e.dependentes || 0) + '"></div>' +
    '<div class="field"><label>Admissão</label><input class="inp" type="date" id="eA" value="' + esc(e.admissao || '') + '"></div><div class="field"><label>Desligamento</label><input class="inp" type="date" id="eD" value="' + esc(e.desligamento || '') + '"></div>' +
    '<div class="field"><label>Situação</label><select class="inp" id="eAt"><option value="1"' + (e.ativo !== false ? ' selected' : '') + '>Ativo</option><option value="0"' + (e.ativo === false ? ' selected' : '') + '>Inativo</option></select></div></div>' +
    '<div class="err" id="eErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Salvar</button></div></form>', {
    onMount: el => { $('#fEm', el).onsubmit = ev => { ev.preventDefault(); const metas = Object.assign({}, e.metas || {}); Object.keys(metas).forEach(k => { metas[k] = valorInput(metas[k] / 100); });
      eqAcaoModal('saveEquipe', [{ id: e.id, nome: $('#eN').value, cargo: $('#eC').value, loja: $('#eL').value, salario: $('#eS').value, metas, comissiona: $('#eCo').value === '1',
        vend: { bravus: $('#eV_bravus').value, bravinhos: $('#eV_bravinhos').value }, admissao: $('#eA').value, desligamento: $('#eD').value, dependentes: $('#eDp').value, ativo: $('#eAt').value === '1' }], 'Cadastro salvo.', $('#eErr')); }; }
  });
}

/* ---------- Fichas ---------- */
function eqIdade(s) { if (!s) return ''; const h = new Date(S.hoje + 'T12:00:00'), n = new Date(s + 'T12:00:00'); let a = h.getFullYear() - n.getFullYear(); if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) a--; return a; }
function eqTempoCasa(s, ate) { if (!s) return ''; const a = new Date(s + 'T12:00:00'), b = new Date((ate || S.hoje) + 'T12:00:00'); const m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0); if (m < 1) return 'menos de 1 mês'; const y = Math.floor(m / 12), r = m % 12; return [y ? y + (y === 1 ? ' ano' : ' anos') : '', r ? r + (r === 1 ? ' mês' : ' meses') : ''].filter(Boolean).join(' e '); }
function eqFichas(F) {
  if (!F.equipe.length) return '<div class="tbl-wrap"><div class="empty">Cadastre a equipe em Equipe e metas para preencher as fichas.</div></div>';
  const li = (r, v) => '<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid var(--line);font-size:13px"><span class="muted">' + r + '</span><span style="text-align:right;word-break:break-all">' + v + '</span></div>';
  return '<div class="cards">' + F.equipe.map(e => { const f = (F.fichas || {})[e.id] || { falta: [] }; const aniv = f.nascimento && f.nascimento.slice(5, 7) === S.hoje.slice(5, 7);
    return '<div class="card c4"><h3 style="margin-bottom:2px">' + esc(f.nomeCompleto || e.nome) + '</h3><div class="muted" style="font-size:12.5px;margin-bottom:8px">' + esc(e.cargo || '') + (e.loja ? ' · ' + EQ_NOME[e.loja] : '') + (e.desligamento ? ' · saiu em ' + ddmmaa(e.desligamento) : '') + '</div>' +
      li('CPF', f.cpfMask || '—') + li('Nascimento', f.nascimento ? ddmmaa(f.nascimento) + ' (' + eqIdade(f.nascimento) + ' anos)' + (aniv ? ' · aniversário este mês' : '') : '—') +
      li('Admissão', e.admissao ? ddmmaa(e.admissao) + ' · ' + eqTempoCasa(e.admissao, e.desligamento) : '—') + li('Pix', f.pix ? (f.pixTipo ? '<span class="muted">' + esc(f.pixTipo) + '</span> ' : '') + esc(f.pix) : '—') + (f.telefone ? li('Telefone', esc(f.telefone)) : '') +
      ((f.falta || []).length ? '<div class="fat-aviso" style="margin-top:10px">Falta preencher: ' + esc(f.falta.join(', ')) + '</div>' : '<div style="margin-top:10px;color:var(--good);font-size:13px;font-weight:600">Ficha completa</div>') +
      '<button class="btn sm pri" style="margin-top:12px" data-a="eqFicha" data-id="' + esc(e.id) + '">Abrir ficha</button></div>'; }).join('') + '</div>' +
    '<p class="muted" style="font-size:12.5px;margin-top:12px">Os dados pessoais ficam só no banco do BRV360, visíveis apenas para administradores, e não vão para as planilhas das lojas nem para o código do sistema. Na lista o CPF aparece escondido; completo, só dentro da ficha.</p>';
}
function eqFichaModal(id) {
  const f = MOTOR.ficha(id); if (!f || f.ok === false) return toast((f && f.errors || ['Ficha não encontrada.']).join(' '), true);
  const inp = (k, r, attrs, full) => '<div class="field"' + (full ? ' style="grid-column:1/-1"' : '') + '><label>' + r + '</label><input class="inp" data-fi="' + k + '" value="' + esc(f[k] || '') + '" autocomplete="off" ' + (attrs || '') + '></div>';
  const sec = t => '<h4 style="grid-column:1/-1;margin:10px 0 0">' + t + '</h4>';
  const tipos = ['CPF', 'Celular', 'E-mail', 'Chave aleatória'];
  abrirModal('Ficha de ' + esc(f.nome), '<form id="fFi">' + (f.atualizadoEm ? '<div class="muted" style="font-size:12.5px;margin-bottom:6px">Atualizada em ' + new Date(f.atualizadoEm).toLocaleString('pt-BR') + (f.atualizadoPor ? ' por ' + esc(f.atualizadoPor) : '') + '</div>' : '') +
    '<div class="grid2">' + sec('Dados pessoais') + inp('nomeCompleto', 'Nome completo', 'maxlength="80"', true) + inp('cpf', 'CPF', 'inputmode="numeric" placeholder="000.000.000-00" maxlength="14"') + inp('nascimento', 'Data de nascimento', 'type="date"') +
    inp('rg', 'RG', 'maxlength="80"') + inp('telefone', 'Telefone / WhatsApp', 'inputmode="tel" maxlength="80"') + inp('email', 'E-mail', 'type="email" maxlength="80"') + inp('pis', 'PIS / NIS', 'maxlength="80"') + inp('endereco', 'Endereço', 'maxlength="200"', true) +
    sec('Trabalho') + inp('cargo', 'Cargo', 'maxlength="30"') + inp('admissao', 'Data de admissão', 'type="date"') +
    sec('Conta para pagamento') + '<div class="field"><label>Tipo da chave Pix</label><select class="inp" data-fi="pixTipo"><option value="">—</option>' + tipos.map(t => '<option' + (f.pixTipo === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>' +
    inp('pix', 'Chave Pix', 'maxlength="80"') + inp('banco', 'Banco', 'maxlength="80"') + '<div class="field"><label>Agência e conta</label><div style="display:flex;gap:6px"><input class="inp" data-fi="agencia" value="' + esc(f.agencia || '') + '" placeholder="Agência" maxlength="80" autocomplete="off"><input class="inp" data-fi="conta" value="' + esc(f.conta || '') + '" placeholder="Conta" maxlength="80" autocomplete="off"></div></div>' +
    sec('Contato de emergência') + inp('emergNome', 'Nome', 'maxlength="80"') + inp('emergTel', 'Telefone', 'inputmode="tel" maxlength="80"') + inp('obs', 'Observações', 'maxlength="200"', true) +
    '</div><div class="err" id="fiErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Salvar ficha</button></div></form>', {
    onMount: el => {
      const cpf = $('[data-fi=cpf]', el); cpf.oninput = () => { const v = cpf.value.replace(/\D/g, '').slice(0, 11); cpf.value = v.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'); };
      $('#fFi', el).onsubmit = ev => { ev.preventDefault(); const d = {}; $$('[data-fi]', el).forEach(i => { d[i.dataset.fi] = i.value.trim(); }); eqAcaoModal('saveFicha', [id, d], 'Ficha salva.', $('#fiErr')); };
    }
  });
}

/* ---------- Regras e tabelas ---------- */
function eqRegrasTab(F) {
  const porLoja = eqPorLoja(F.comp);
  const lista = fx => fx.map((f, i) => { const nx = fx[i + 1]; return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:13px"><span>' + (nx ? 'De ' + f.de + '% até abaixo de ' + nx.de + '% da meta' : f.de + '% da meta ou mais') + '</span><b class="num">' + pctS(f.pct) + '</b></div>'; }).join('');
  let h = '<div class="cards">';
  if (porLoja) { const regra = {}; F.linhas.forEach(l => (l.porLoja || []).forEach(p => { if (p.regra && !regra[p.loja]) regra[p.loja] = p; }));
    h += LOJAS_PDV.map(c => { const p = regra[c];
      if (!p) return '<div class="card c6"><h3>' + dotLoja(c) + EQ_NOME[c] + '</h3><p class="muted">Sem regra vigente no PDV ou ninguém da equipe ligado a esta loja.</p></div>';
      const fx = p.regra.faixas;
      return '<div class="card c6"><h3>' + dotLoja(c) + 'Comissão na ' + EQ_NOME[c] + ' <span class="muted" style="font-size:12px;font-weight:400">regra ' + esc(p.regra.id) + ' do PDV</span></h3>' +
        '<p class="muted" style="font-size:12.5px;margin:0 0 6px">O faturamento total da loja no mês destrava a faixa; o % vale sobre a base elegível de cada pessoa na loja.</p>' +
        fx.map((f, i) => '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:13px;' + (i === p.faixa ? 'font-weight:700' : '') + '"><span>Loja faturando ' + (f.ate == null ? Rc0(f.de) + ' ou mais' : 'de ' + Rc(f.de) + ' até ' + Rc(f.ate)) + (i === p.faixa ? ' ← este mês' : '') + '</span><b class="num">' + pctS(f.pct) + '</b></div>').join('') +
        '<p class="muted" style="font-size:12px;margin-top:6px">Para mudar as faixas, altere a regra de comissão no sistema (PDV) da loja; o BRV360 lê a regra vigente na próxima sincronização.</p></div>'; }).join(''); }
  h += '</div>';
  h += '<div class="cards"><div class="card c12"><h3>Como o sistema calcula</h3>' + [
    ['Base elegível', 'o que a pessoa vendeu como vendedora responsável em cada loja e já foi recebido: parte paga na hora + fiado quando é pago, menos trocas e devoluções do mês; fiado a receber não entra'],
    ['Faixa', 'destravada pelo faturamento total da loja no mês, nas faixas da regra de comissão do PDV da loja; o faturamento da loja não é base de pagamento'],
    ['Comissão', '% da faixa destravada × base elegível da pessoa, em cada loja separadamente'],
    ['Salário do mês', 'mês de 30 dias; quem entra ou sai no meio do mês recebe os dias trabalhados'],
    ['Faltas e DSR', 'cada dia = salário ÷ 30'], ['INSS e IRRF', 'sobre o salário bruto (salário + comissão + bônus − faltas)'],
    ['Total a pagar', 'bruto − INSS − IRRF − adiantamentos − outros descontos']].map(([a, b]) => '<div style="display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><b>' + a + '</b><span class="muted" style="text-align:right">' + b + '</span></div>').join('') + '</div></div>';
  const T = F.tabelas; let ant = 0;
  h += '<div class="cards" style="margin-top:16px"><div class="card c6"><h3>INSS 2026 (empregado)</h3>' + T.inss.map(f => { const s = (ant ? 'De ' + Rc(ant + 1) + ' até ' : 'Até ') + Rc(f[0]); ant = f[0]; return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:13px"><span>' + s + '</span><b>' + pctS(f[1]) + '</b></div>'; }).join('') + '<p class="muted" style="font-size:12.5px">Cálculo progressivo, faixa a faixa.</p></div>';
  ant = 0;
  h += '<div class="card c6"><h3>IRRF 2026 (mensal)</h3>' + T.irrf.map(f => { const s = f[0] === null ? 'Acima de ' + Rc(ant) : (ant ? 'De ' + Rc(ant + 1) + ' até ' : 'Até ') + Rc(f[0]); ant = f[0] || ant; return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line);font-size:13px"><span>' + s + '</span><b>' + (f[1] ? pctS(f[1]) + ' − ' + Rc(f[2]) : 'isento') + '</b></div>'; }).join('') +
    '<p class="muted" style="font-size:12.5px">Dedução por dependente ' + Rc(T.dep) + ' ou desconto simplificado de ' + Rc(T.simplificado) + ' (o que for maior), com a redução mensal da Lei 15.270/2025.</p></div></div>';
  return h;
}
const eqFaixaLinha = (de, pct) => '<div class="eq-fx" style="display:flex;gap:8px;align-items:center;margin:6px 0;flex-wrap:wrap"><span class="muted">a partir de</span><input class="inp num fx-de" style="width:80px" inputmode="decimal" value="' + (de ?? '') + '"><span class="muted">% da meta →</span><input class="inp num fx-pct" style="width:80px" inputmode="decimal" value="' + String(pct ?? '').replace('.', ',') + '"><span class="muted">%</span><button type="button" class="btn xs ghost" data-a="eqFxDel" aria-label="Remover faixa">×</button></div>';
function eqRegrasModal() {
  const F = eqF(); const RL = F.regras.lojas || {};
  const bloco = c => { const R = RL[c] || { minimo: 0, faixas: F.regras.faixas };
    return '<div class="card" style="margin-bottom:12px;box-shadow:none;border:1px solid var(--line)"><h3>' + EQ_NOME[c] + '</h3>' +
      '<div class="field"><label>Faturamento mínimo da loja no mês para liberar a comissão (R$)</label><input class="inp num" data-min="' + c + '" inputmode="decimal" value="' + centsInp(R.minimo) + '" placeholder="0 = sempre liberada"></div>' +
      '<label class="muted" style="font-size:12.5px">Faixas: a partir de X% da meta individual na loja → Y% de comissão sobre o que vendeu ali</label>' +
      '<div data-fx="' + c + '">' + R.faixas.map(f => eqFaixaLinha(f.de, f.pct)).join('') + '</div><button type="button" class="btn xs" data-a="eqFxAdd" data-loja="' + c + '">+ Faixa</button></div>'; };
  abrirModal('Regras de comissão por loja', '<form id="fRg"><p class="muted" style="font-size:12.5px;margin:0 0 10px">Valem de dezembro de 2026 em diante e para os meses que ainda não foram fechados.</p>' + LOJAS_PDV.map(bloco).join('') + '<div class="err" id="rgErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Salvar regras</button></div></form>', {
    onMount: el => { $('#fRg', el).onsubmit = ev => { ev.preventDefault();
      const lojas = {}; LOJAS_PDV.forEach(c => { lojas[c] = { minimo: $('[data-min="' + c + '"]', el).value, faixas: $$('[data-fx="' + c + '"] .eq-fx', el).map(r => ({ de: $('.fx-de', r).value, pct: $('.fx-pct', r).value })).filter(f => String(f.de).trim() !== '' || String(f.pct).trim() !== '') }; });
      eqAcaoModal('saveFolhaRegras', [{ lojas }], 'Regras salvas.', $('#rgErr')); }; }
  });
}

Object.assign(ACTIONS, {
  eqMes: el => { const c = addMes(eqComp(), +el.dataset.v); if (c > mesKey(S.hoje)) return; S.ui.eqm = c; render(); },
  eqFechar: async () => { const F = eqF(); if (await confirmar('Fechar ' + mesLabel(F.comp) + '?', (F.mesEmAndamento ? '<p>O mês ainda não terminou. Vendas feitas depois do fechamento não entram na comissão deste mês.</p>' : '') + 'Os valores ficam congelados: total a pagar de <b>' + Rc(F.tot.aPagar) + '</b>. Depois de fechar, é só marcar cada pagamento.', 'Fechar o mês', false)) vdAcao('fecharFolha', [F.comp], 'Mês fechado.'); },
  eqReabrir: async () => { const comp = eqComp(); if (await confirmar('Reabrir ' + mesLabel(comp) + '?', 'Os valores voltam a ser calculados com as vendas atuais.', 'Reabrir')) vdAcao('reabrirFolha', [comp], 'Mês reaberto.'); },
  eqItem: el => eqItem(el.dataset.id, el.dataset.t),
  eqDel: async el => { if (await confirmar('Remover este lançamento?', 'O valor deixa de contar no pagamento do mês.', 'Remover')) vdAcao('delFolhaItem', [eqComp(), el.dataset.id, el.dataset.item], 'Lançamento removido.'); },
  eqAjuste: el => eqAjuste(el.dataset.id),
  eqPago: el => eqPagoModal(el.dataset.id),
  eqDespago: async el => { if (await confirmar('Desfazer o pagamento?', 'O pagamento volta a ficar pendente.', 'Desfazer')) vdAcao('marcarPago', [eqComp(), el.dataset.id, { desfazer: true }], 'Pagamento desfeito.'); },
  eqCopiaPix: el => { const t = el.dataset.v; (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Chave Pix copiada.')).catch(() => toast('Não consegui copiar; selecione a chave e copie.', true)); },
  eqNovo: () => eqEmpModal(null),
  eqEditar: el => { const e = eqF().equipe.find(x => x.id === el.dataset.id); if (e) eqEmpModal(e); },
  eqFicha: el => eqFichaModal(el.dataset.id),
  eqRegras: () => eqRegrasModal(),
  eqFxAdd: el => { $('[data-fx="' + el.dataset.loja + '"]').insertAdjacentHTML('beforeend', eqFaixaLinha('', '')); },
  eqFxDel: el => { el.closest('.eq-fx').remove(); }
});
// meta do mês digitada direto na tabela de Equipe e metas
document.addEventListener('change', async ev => {
  const i = ev.target; if (!i.matches || !i.matches('[data-metames]')) return;
  const F = eqF(); const l = F.linhas.find(x => x.id === i.dataset.metames); if (!l) return;
  const metas = {}; (l.porLoja || []).forEach(p => { metas[p.loja] = p.meta ? valorInput(p.meta / 100) : ''; });
  $$('[data-metames="' + i.dataset.metames + '"]').forEach(x => { metas[x.dataset.loja] = x.value; });
  try { await eqSalvar(MOTOR.acao('saveFolhaMetas', [F.comp, l.id, metas]), 'Meta do mês salva.'); } catch (e) { toast(e.message, true); }
});
