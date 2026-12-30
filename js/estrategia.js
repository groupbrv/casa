/* BRV360 • Planejamento estratégico: objetivos anuais, indicadores calculados com dados reais,
   metas intermediárias, alertas de risco e desdobramento em 12/6/3 meses com ações mensais e
   prioridades semanais. Dados: objetivos e objetivo_acoes (banco); indicadores a partir de
   metas de faturamento/vendas (MP), contas (lancamentos) e economias (metas + aportes). */
const EST = {
  ABAS: [['plano', 'Plano de ação'], ['rotina', 'Rotina e dicas']],
  STATUS: { a_fazer: 'A fazer', andamento: 'Em andamento', concluida: 'Concluída', bloqueada: 'Bloqueada' },
  PRIOR: { alta: 'Alta', media: 'Média', baixa: 'Baixa' },
  TIPO: { faturamento: 'Crescimento financeiro', despesas: 'Redução de despesas', projeto: 'Projeto', reserva: 'Reserva financeira', outro: 'Outro' },
  COR: { faturamento: '#257de0', despesas: '#f47230', projeto: '#00b894', reserva: '#f2a600', outro: '#6a4ce2' },
  ano() { const anos = [...new Set((S.A.obj || []).map(o => o.ano))].sort(); const atual = +S.hoje.slice(0, 4); return S.ui.estAno || (anos.includes(atual) ? atual : anos.find(a => a > atual) || anos[anos.length - 1] || atual + 1); },
  objs: ano => (S.A.obj || []).filter(o => o.ano === ano).sort((a, b) => a.ordem - b.ordem),
  acoes: id => (S.A.oa || []).filter(a => a.objetivo_id === id).sort((a, b) => a.competencia.localeCompare(b.competencia) || (a.semana || 9) - (b.semana || 9) || a.ordem - b.ordem),
  meses: ano => Array.from({ length: 12 }, (_, i) => ano + '-' + String(i + 1).padStart(2, '0')),
  mesAtual: () => S.hoje.slice(0, 7),
  // meses fechados do ano (antes do mês atual)
  fechados: ano => EST.meses(ano).filter(mk => mk < EST.mesAtual()),
  diasAte: d => d ? Math.round((Date.parse(d + 'T12:00:00') - Date.parse(S.hoje + 'T12:00:00')) / 864e5) : null
};
const estPct = (v, c = 0) => v == null || !isFinite(v) ? '—' : (Math.round(v * 100 * 10 ** c) / 10 ** c).toLocaleString('pt-BR') + '%';
const estChip = (k, t) => { const m = { ok: ['var(--good-soft)', 'var(--good)', '▲'], at: ['var(--warn-soft)', 'var(--warn)', '●'], risco: ['var(--crit-soft)', 'var(--crit)', '▼'], ag: ['var(--line)', 'var(--muted)', '◷'], fim: ['var(--good-soft)', 'var(--good)', '✓'] }[k] || ['var(--line)', 'var(--muted)', '○'];
  return '<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:' + m[0] + ';color:' + m[1] + ';white-space:nowrap"><span aria-hidden="true">' + m[2] + '</span>' + t + '</span>'; };
const estBarra = (p, cor, h) => '<div style="height:' + (h || 8) + 'px;border-radius:6px;background:var(--chart-track);position:relative;overflow:hidden"><i style="position:absolute;left:0;top:0;bottom:0;width:' + Math.max(0, Math.min(100, (p || 0) * 100)).toFixed(1) + '%;background:' + cor + ';border-radius:6px"></i></div>';

/* ---------- indicadores por tipo (dados reais) ---------- */
function estFaturamento(o) {
  const F = MP.frentes(); const P = MP.periodo('ano', o.ano);
  const meta = o.valor_meta != null ? +o.valor_meta : r2(soma(F.map(f => MP.metaPeriodo(f, P) || 0)));
  const reais = F.map(f => MP.realPeriodo(f, P)).filter(v => v != null); const real = reais.length ? r2(soma(reais)) : null;
  const I = MP.indicadores(meta, real, P);
  const marcos = [1, 2, 3, 4].map(q => { const Q = MP.periodo('trimestre', o.ano, q); const ms = Q.meses; const mm = soma(F.map(f => MP.metaPeriodo(f, Q) || 0));
    const rr = ms[0] + '-01' <= S.hoje ? soma(F.map(f => MP.realPeriodo(f, Q) || 0)) : null; return { nome: q + 'º trimestre', fim: addMes(ms[2], 1) + '-01', meta: mm, real: rr }; });
  const alertas = [];
  if (I.passou && I.proj != null && meta && I.proj < meta * 0.95 && real) alertas.push('Projeção de ' + brl0(I.proj) + ' (' + estPct(I.proj / meta) + ' da meta) no ritmo atual.');
  const ultFech = EST.fechados(o.ano).slice(-1)[0];
  const semLanc = ultFech ? F.filter(f => !f.auto && MP.metaMes(f, ultFech) != null && MP.realMes(f, ultFech) == null) : [];
  if (semLanc.length) alertas.push('Lançar o realizado de ' + mesLabel(ultFech) + ': ' + semLanc.map(f => f.nome).join(', ') + '.');
  F.forEach(f => { if (semLanc.includes(f)) return; if (!f.auto && !EST.fechados(o.ano).some(mk => MP.realMes(f, mk) != null)) return;
    const v = MP.realPeriodo(f, P), mm = MP.metaPeriodo(f, P); if (I.passou && mm && v != null) { const pf = MP.indicadores(mm, v, P); if (pf.proj != null && pf.proj < mm * 0.9) alertas.push(f.nome + ' projeta ' + estPct(pf.proj / mm) + ' da meta.'); } });
  return { progresso: I.pct, atual: real, alvo: meta, txtAtual: real != null ? brl0(real) : 'R$ 0', txtAlvo: brl0(meta), sub: I.proj != null ? 'projeção ' + brl0(I.proj) : I.passou ? '' : 'começa em ' + mesLabel(o.ano + '-01'), I, marcos, alertas,
    status: !I.passou ? 'ag' : alertas.length ? (real && I.proj != null && I.proj < meta * 0.9 ? 'risco' : 'at') : 'ok' };
}
function estContasMes(cfg) { // total das contas por competência, no escopo do objetivo
  const esp = cfg.escopo && cfg.escopo !== 'todas' ? (S.espacos.find(e => e.slug === cfg.escopo) || {}).id : null;
  const merc = new Set(cfg.excluir_mercadoria ? (S.A.cad || []).filter(c => c.tipo === 'categoria' && /mercadoria/i.test(c.nome)).map(c => c.id) : []);
  const por = {}, porCat = {};
  (S.A.lanc || []).forEach(l => { if (!l.competencia || st(l).k === 'cancelada') return; if (esp && l.espaco_id !== esp) return; if (l.categoria_id && merc.has(l.categoria_id)) return;
    const mk = l.competencia.slice(0, 7); const v = valorEfetivo(l); por[mk] = (por[mk] || 0) + v; const c = porCat[mk] = porCat[mk] || {}; const k = l.categoria_id || '_'; c[k] = (c[k] || 0) + v; });
  return { por, porCat };
}
function estDespesas(o) {
  const cfg = o.config || {}; const pctR = (+cfg.reducao_pct || 20) / 100; const D = estContasMes(cfg);
  const antes = Object.keys(D.por).filter(mk => mk < o.ano + '-01' && mk < EST.mesAtual()).sort().slice(-3);
  const sugerida = antes.length ? r2(soma(antes.map(mk => D.por[mk])) / antes.length) : null;
  const ref = cfg.referencia != null ? +cfg.referencia : sugerida;
  const meses = EST.meses(o.ano).map((mk, i) => ({ mk, alvo: ref != null ? r2(ref * (1 - pctR * (i + 1) / 12)) : null, real: mk < EST.mesAtual() && D.por[mk] ? r2(D.por[mk]) : null, previsto: mk >= EST.mesAtual() ? r2(D.por[mk] || 0) : null }));
  const fech = meses.filter(m => m.real != null);
  const economia = ref != null ? r2(soma(fech.map(m => ref - m.real))) : null;
  const ult = fech.slice(-3); const mediaUlt = ult.length ? soma(ult.map(m => m.real)) / ult.length : null;
  const reducaoAtual = ref && mediaUlt != null ? 1 - mediaUlt / ref : null;
  const progresso = reducaoAtual != null ? Math.min(1, Math.max(0, reducaoAtual) / pctR) : null;
  const alertas = [];
  if (ref == null) alertas.push('Defina o valor de referência das contas mensais.');
  const semDados = EST.fechados(o.ano).filter(mk => !D.por[mk]); if (semDados.length) alertas.push('Sem contas lançadas em ' + semDados.map(mk => mesLabel(mk)).join(', ') + '.');
  const u = fech[fech.length - 1]; if (u && u.alvo != null && u.real > u.alvo) alertas.push(mesTitulo(u.mk) + ': contas de ' + brl0(u.real) + ', acima do alvo de ' + brl0(u.alvo) + '.');
  // oportunidades: maiores categorias no último período conhecido (fechado; se nenhum, o de referência)
  const base = ult.length ? ult.map(m => m.mk) : antes; const tot = {};
  base.forEach(mk => Object.entries(D.porCat[mk] || {}).forEach(([k, v]) => { tot[k] = (tot[k] || 0) + v / base.length; }));
  const refCat = {}; antes.forEach(mk => Object.entries(D.porCat[mk] || {}).forEach(([k, v]) => { refCat[k] = (refCat[k] || 0) + v / antes.length; }));
  const nomeCat = id => { const c = (S.A.cad || []).find(x => x.id === id); return c ? c.nome : 'Sem categoria'; };
  const oport = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ nome: nomeCat(k), v: r2(v), corte: r2(v * pctR), var: refCat[k] ? v / refCat[k] - 1 : null }));
  const marcos = [3, 6, 9, 12].map(m => ({ nome: '−' + Math.round(pctR * 100 * m / 12) + '% até ' + mesLabel(o.ano + '-' + String(m).padStart(2, '0')), fim: addMes(o.ano + '-' + String(m).padStart(2, '0'), 1) + '-01', meta: meses[m - 1].alvo, real: meses[m - 1].real }));
  return { progresso, ref, sugerida, refSugeridaMeses: antes, meses, economia, reducaoAtual, oport, marcos, alertas, pctR,
    txtAtual: reducaoAtual != null ? estPct(reducaoAtual, 1) : '—', txtAlvo: '−' + Math.round(pctR * 100) + '%', sub: economia != null && fech.length ? 'economia efetiva ' + brl0(economia) : ref != null ? 'referência ' + brl0(ref) + '/mês' : '',
    status: ref == null ? 'at' : !fech.length ? (EST.fechados(o.ano).length ? 'at' : 'ag') : alertas.length ? 'risco' : 'ok' };
}
function estProjeto(o) {
  const ac = EST.acoes(o.id); const total = ac.length; const feitas = ac.filter(a => a.status === 'concluida').length;
  const atrasadas = ac.filter(a => a.status !== 'concluida' && a.prazo && a.prazo < S.hoje);
  const bloq = ac.filter(a => a.status === 'bloqueada');
  const etapas = []; ac.forEach(a => { const k = a.etapa || 'Geral'; let e = etapas.find(x => x.nome === k); if (!e) etapas.push(e = { nome: k, acoes: [] }); e.acoes.push(a); });
  etapas.forEach(e => { e.ini = e.acoes.map(a => a.competencia).sort()[0]; e.fim = e.acoes.map(a => a.prazo || addMes(a.competencia.slice(0, 7), 1) + '-01').sort().slice(-1)[0]; e.feito = e.acoes.every(a => a.status === 'concluida'); });
  const prev = soma(ac.map(a => +a.custo_previsto || 0)), realC = soma(ac.map(a => +a.custo_real || 0));
  const inv = o.config && o.config.investimento_previsto != null ? +o.config.investimento_previsto : null;
  const alertas = atrasadas.map(a => 'Atrasada: ' + a.titulo + ' (prazo ' + ddmmaa(a.prazo) + ').').concat(bloq.map(a => 'Bloqueada: ' + a.titulo + '.'));
  if (inv != null && realC > inv) alertas.push('Gasto real (' + brl0(realC) + ') acima do investimento previsto (' + brl0(inv) + ').');
  const marcos = etapas.map(e => ({ nome: e.nome, fim: e.fim, feito: e.feito }));
  const prox = etapas.find(e => !e.feito);
  return { progresso: total ? feitas / total : 0, feitas, total, etapas, prev, realC, inv, atrasadas, alertas, marcos, prox,
    txtAtual: feitas + ' de ' + total, txtAlvo: 'etapas', sub: prox ? 'próxima: ' + prox.nome : 'todas concluídas',
    status: total && feitas === total ? 'fim' : atrasadas.length || bloq.length ? 'risco' : ac.some(a => a.status !== 'a_fazer') || ac.some(a => a.competencia.slice(0, 7) <= EST.mesAtual()) ? 'ok' : 'ag' };
}
function estReserva(o) {
  const cfg = o.config || {}; const ids = new Set(cfg.metas_economia || []); const alvo = +o.valor_meta || 0;
  const ap = (S.A.aportes || []).filter(a => ids.has(a.meta_id) && a.data);
  const ini = cfg.saldo_inicial != null ? +cfg.saldo_inicial : r2(soma(ap.filter(a => a.data < o.ano + '-01-01').map(a => +a.valor)));
  const doAno = ap.filter(a => a.data.slice(0, 4) === String(o.ano));
  const meses = EST.meses(o.ano).map((mk, i) => ({ mk, aporte: r2(soma(doAno.filter(a => a.data.slice(0, 7) === mk).map(a => +a.valor))), esperado: r2(ini + (alvo - ini) * (i + 1) / 12) }));
  let acc = ini; meses.forEach(m => { acc += m.aporte; m.saldo = r2(acc); });
  const saldo = r2(ini + soma(doAno.filter(a => a.data <= S.hoje).map(a => +a.valor)));
  const restante = Math.max(0, r2(alvo - saldo));
  const mesesRest = EST.meses(o.ano).filter(mk => mk >= EST.mesAtual()).length || 0;
  const aporteNec = mesesRest ? r2(restante / mesesRest) : null;
  const alertas = [];
  if (!ids.size && cfg.saldo_inicial == null) alertas.push('Vincule as economias que formam a reserva.');
  const u = EST.fechados(o.ano).slice(-1)[0]; const mu = u && meses.find(m => m.mk === u);
  if (mu && mu.saldo < mu.esperado * 0.95) alertas.push('Saldo de ' + brl0(mu.saldo) + ' em ' + mesLabel(u) + ', abaixo do esperado (' + brl0(mu.esperado) + ').');
  const marcos = [3, 6, 9, 12].map(m => ({ nome: brl0(meses[m - 1].esperado) + ' até ' + mesLabel(meses[m - 1].mk), fim: addMes(meses[m - 1].mk, 1) + '-01', meta: meses[m - 1].esperado, real: meses[m - 1].mk < EST.mesAtual() ? meses[m - 1].saldo : null }));
  return { progresso: alvo ? saldo / alvo : null, ini, saldo, restante, aporteNec, mesesRest, meses, alertas, marcos, aportesAno: r2(soma(doAno.map(a => +a.valor))),
    txtAtual: brl0(saldo), txtAlvo: brl0(alvo), sub: aporteNec != null && restante > 0 ? 'aporte necessário ' + brl0(aporteNec) + '/mês' : restante === 0 ? 'meta alcançada' : '',
    status: saldo >= alvo && alvo ? 'fim' : alertas.length ? 'risco' : EST.fechados(o.ano).length ? 'ok' : 'ag' };
}
function estCalc(o) {
  const k = o.tipo === 'faturamento' ? estFaturamento(o) : o.tipo === 'despesas' ? estDespesas(o) : o.tipo === 'reserva' ? estReserva(o) : estProjeto(o);
  if (o.status === 'concluido') k.status = 'fim';
  const prazo = EST.diasAte(o.prazo); if (prazo != null && prazo < 0 && k.status !== 'fim') { k.status = 'risco'; k.alertas.unshift('Prazo vencido em ' + ddmmaa(o.prazo) + '.'); }
  else if (prazo != null && prazo <= 60 && k.progresso != null && k.progresso < 0.8 && k.status !== 'fim') k.alertas.push('Faltam ' + prazo + ' dias para o prazo e o progresso está em ' + estPct(k.progresso) + '.');
  k.proxMarco = (k.marcos || []).find(m => m.fim >= S.hoje && !m.feito) || null;
  return k;
}
const estStatusTxt = { ok: 'No prazo', at: 'Atenção', risco: 'Em risco', ag: 'Aguardando início', fim: 'Concluído' };

/* ---------- página ---------- */
function estCabecalho(rotaBase, titulo, sub, abas, aba, acoes) {
  const ano = EST.ano();
  const head = pageHead(titulo, sub.replace('{ano}', ano), acoes || '');
  const nav = '<div class="filters"><span class="lbl">Ano</span><div class="mesnav"><button data-a="estAno" data-v="-1" aria-label="Ano anterior">‹</button><span>' + ano + '</span><button data-a="estAno" data-v="1" aria-label="Próximo ano">›</button></div><span class="muted" style="font-size:12.5px">Indicadores recalculados automaticamente com vendas, contas, metas e aportes.</span></div>';
  const tabs = '<div class="tabs">' + abas.map(([k, t]) => '<a href="#/' + rotaBase + (k ? '/' + k : '') + '" class="' + (k === aba ? 'on' : '') + '">' + t + '</a>').join('') + '</div>';
  return { head, nav, tabs, ano };
}
PAGES.estrategia = {
  html() {
    const aba = EST.ABAS.some(a => a[0] === rota().sub) ? rota().sub : 'plano';
    const { head, nav, tabs, ano } = estCabecalho('estrategia', 'Planejamento estratégico', 'Plano de ação de {ano}: o que fazer em cada mês e semana para atingir os objetivos', EST.ABAS, aba,
      podeEditar() ? '<button class="btn sm" data-a="estNovaAcao">+ Ação</button><button class="btn sm pri" data-a="estNovoObj">+ Objetivo</button>' : '');
    if (S.objErro) return head + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>O planejamento estratégico ainda não foi ativado no banco de dados.</div></div>';
    const objs = EST.objs(ano);
    if (!objs.length) return head + nav + tabs + '<div class="tbl-wrap"><div class="empty"><b>Nenhum objetivo em ' + ano + '</b>' + (podeEditar() ? 'Use "+ Objetivo" para cadastrar.' : '') + '</div></div>';
    const calc = objs.map(o => ({ o, k: estCalc(o) }));
    const aviso = '<div class="muted" style="font-size:12.5px;margin:-4px 0 12px">Os números e gráficos dos objetivos ficam em <a href="#/metas">Economias e metas → Objetivos ' + ano + '</a>.</div>';
    return head + nav + tabs + aviso + (aba === 'rotina' ? estRotina(calc, ano) : estPlano(calc, ano));
  }
};
// Economias e metas: objetivos (números e visuais) + economias existentes
const EST_ABAS_METAS = [['', 'Objetivos {ano}'], ['indicadores', 'Indicadores'], ['economias', 'Economias'], ['arquivadas', 'Arquivadas']];
const estMetasOrig = PAGES.metas.html;
PAGES.metas.html = function (sub) {
  const aba = sub === 'indicadores' || sub === 'economias' || sub === 'arquivadas' ? sub : '';
  const ano = EST.ano(); const abas = EST_ABAS_METAS.map(([k, t]) => [k, t.replace('{ano}', ano)]);
  const tabsHtml = '<div class="tabs">' + abas.map(([k, t]) => '<a href="#/metas' + (k ? '/' + k : '') + '" class="' + (k === aba ? 'on' : '') + '">' + t + '</a>').join('') + '</div>';
  if (aba === 'economias' || aba === 'arquivadas') {
    if (S.esp === 'todos') return pageHead('Economias e metas', 'Visão geral') + tabsHtml + '<div class="tbl-wrap"><div class="empty"><b>Escolha uma área</b>As economias são de cada área: escolha Casa, Bravus, Bravinhos ou Hub no menu de áreas.</div></div>';
    const h = estMetasOrig.call(this, aba === 'arquivadas' ? 'arquivadas' : '');
    return h.replace(/<div class="tabs"><a href="#\/metas"[\s\S]*?<\/div>/, tabsHtml);
  }
  const { head, nav } = estCabecalho('metas', 'Economias e metas', 'Objetivos de {ano}: progresso, metas intermediárias, alertas e indicadores com dados reais', abas, aba,
    podeEditar() ? '<button class="btn sm pri" data-a="estNovoObj">+ Objetivo</button>' : '');
  if (S.objErro) return head + tabsHtml + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>Os objetivos ainda não foram ativados no banco de dados.</div></div>';
  const objs = EST.objs(ano);
  if (!objs.length) return head + nav + tabsHtml + '<div class="tbl-wrap"><div class="empty"><b>Nenhum objetivo em ' + ano + '</b>' + (podeEditar() ? 'Use "+ Objetivo" para cadastrar.' : '') + '</div></div>';
  const calc = objs.map(o => ({ o, k: estCalc(o) }));
  return head + nav + tabsHtml + (aba === 'indicadores' ? estObjetivos(calc) : estExecutiva(calc, ano));
};
function estCard(o, k, compacto) {
  const cor = EST.COR[o.tipo]; const d = EST.diasAte(o.prazo);
  return '<div class="card' + (compacto ? '' : ' c6') + '" style="border-top:4px solid ' + cor + '"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div class="muted" style="font-size:12px">' + esc(EST.TIPO[o.tipo] || '') + '</div><h3 style="margin:2px 0 0">' + esc(o.titulo) + '</h3></div>' + estChip(k.status, estStatusTxt[k.status]) + '</div>' +
    (compacto ? '<div style="display:flex;align-items:baseline;gap:8px;margin:12px 0 6px"><span class="num" style="font-size:28px;font-weight:800">' + estPct(k.progresso) + '</span><span class="muted" style="font-size:13px">' + esc(k.txtAtual) + ' de ' + esc(k.txtAlvo) + '</span></div>' + estBarra(k.progresso, cor, 10) + '<div class="muted" style="font-size:12.5px;margin-top:6px">' + esc(k.sub || '') + '</div>'
      : '<div style="display:flex;align-items:center;gap:16px;margin:12px 0 4px">' + estAnel(k.progresso, cor) + '<div style="min-width:0"><div class="num" style="font-size:22px;font-weight:800;line-height:1.15">' + esc(k.txtAtual) + '</div><div class="muted" style="font-size:13px">de ' + esc(k.txtAlvo) + '</div><div style="font-size:12.5px;margin-top:4px">' + esc(k.sub || '') + '</div></div></div>' + estCurva(o, k, cor)) +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;font-size:12.5px"><div><span class="muted">Prazo</span><br><b>' + (o.prazo ? ddmmaa(o.prazo) : '—') + '</b>' + (d != null && d >= 0 ? ' <span class="muted">(' + d + ' dias)</span>' : '') + '</div><div><span class="muted">Responsável</span><br><b>' + esc(o.responsavel || '—') + '</b></div>' +
    '<div style="grid-column:1/-1"><span class="muted">Próxima meta intermediária</span><br><b>' + (k.proxMarco ? esc(k.proxMarco.nome) + (k.proxMarco.meta != null && o.tipo !== 'despesas' ? '' : '') : '—') + '</b></div></div>' +
    (k.alertas.length ? '<div style="margin-top:10px">' + k.alertas.slice(0, compacto ? 2 : 4).map(a => '<div style="font-size:12.5px;color:var(--crit);display:flex;gap:6px"><span aria-hidden="true">⚠</span><span>' + esc(a) + '</span></div>').join('') + '</div>' : '') +
    (compacto ? '' : '<div style="margin-top:12px;display:flex;gap:8px"><a class="btn sm" href="#/metas/indicadores" data-a="estFoco" data-id="' + o.id + '">Detalhes</a>' + (podeEditar() && o.tipo === 'reserva' && (o.config && o.config.metas_economia || [])[0] ? '<button class="btn sm good" data-a="estAporte" data-meta="' + o.config.metas_economia[0] + '" data-s="1">+ Registrar valor guardado</button>' : '') + (podeEditar() ? '<button class="btn sm ghost" data-a="estEditObj" data-id="' + o.id + '">Editar</button>' : '') + '</div>') + '</div>';
}
function estSemanaDe(d) { return Math.min(5, Math.ceil(+d.slice(8, 10) / 7)); }
function estPrioridades(calc, mk, semana) {
  const ids = new Set(calc.map(c => c.o.id)); const ordem = { alta: 0, media: 1, baixa: 2 };
  return (S.A.oa || []).filter(a => ids.has(a.objetivo_id) && a.competencia.slice(0, 7) === mk && a.status !== 'concluida' && (a.semana == null || a.semana === semana || a.semana < semana))
    .sort((a, b) => ordem[a.prioridade] - ordem[b.prioridade] || (a.semana || 9) - (b.semana || 9));
}
function estAcaoLinha(a, calc, mostrarObj) {
  const o = calc.find(c => c.o.id === a.objetivo_id); const cor = o ? EST.COR[o.o.tipo] : 'var(--muted)';
  const atras = a.status !== 'concluida' && a.prazo && a.prazo < S.hoje;
  return '<div style="display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:1px solid var(--line)">' +
    (podeEditar() ? '<input type="checkbox" aria-label="Concluída" data-est-ok="' + a.id + '"' + (a.status === 'concluida' ? ' checked' : '') + ' style="margin-top:3px">' : '') +
    '<div style="flex:1;min-width:0"><div style="' + (a.status === 'concluida' ? 'text-decoration:line-through;opacity:.6' : '') + '">' + esc(a.titulo) + '</div><div class="muted" style="font-size:12px"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:' + cor + ';margin-right:4px"></i>' + (mostrarObj && o ? esc(o.o.titulo) + ' · ' : '') + (a.etapa ? esc(a.etapa) + ' · ' : '') + (a.semana ? 'semana ' + a.semana + ' · ' : '') + esc(a.responsavel || 'sem responsável') + (a.prazo ? ' · prazo ' + ddmmaa(a.prazo) : '') + (atras ? ' · <b style="color:var(--crit)">atrasada</b>' : '') + '</div></div>' +
    '<span class="pill" style="background:' + (a.prioridade === 'alta' ? 'var(--crit-soft);color:var(--crit)' : a.prioridade === 'media' ? 'var(--warn-soft);color:var(--warn)' : 'var(--line)') + '">' + EST.PRIOR[a.prioridade] + '</span>' +
    (a.status !== 'a_fazer' && a.status !== 'concluida' ? '<span class="pill" style="background:var(--info-soft);color:var(--info)">' + EST.STATUS[a.status] + '</span>' : '') +
    (podeEditar() ? '<button class="btn xs ghost" data-a="estEditAcao" data-id="' + a.id + '">Editar</button>' : '') + '</div>';
}
function estExecutiva(calc, ano) {
  const n = k => calc.filter(c => c.k.status === k).length;
  const geral = calc.length ? soma(calc.map(c => Math.min(1, Math.max(0, c.k.progresso || 0)))) / calc.length : 0;
  const alertas = calc.flatMap(c => c.k.alertas.map(a => ({ c, a })));
  const mk = EST.mesAtual() < ano + '-01' ? ano + '-01' : EST.mesAtual() > ano + '-12' ? ano + '-12' : EST.mesAtual();
  const sem = EST.mesAtual() === mk ? estSemanaDe(S.hoje) : 1;
  const prio = estPrioridades(calc, mk, sem).slice(0, 8);
  return '<div style="display:grid;grid-template-columns:minmax(240px,1fr) 2fr;gap:16px;margin-bottom:16px" class="mp-hero">' +
    '<div style="padding:18px;border-radius:14px;background:var(--navy);color:#fff"><div style="opacity:.8;font-size:13px">Progresso médio dos objetivos · ' + ano + '</div><div class="num" style="font-size:44px;font-weight:800;margin:8px 0">' + estPct(geral) + '</div>' +
    '<div style="margin-bottom:12px;background:rgba(255,255,255,.12);border-radius:6px;height:10px;position:relative;overflow:hidden"><i style="position:absolute;left:0;top:0;bottom:0;width:' + (geral * 100).toFixed(1) + '%;background:#fff;border-radius:6px"></i></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' + ['ok', 'at', 'risco', 'ag', 'fim'].filter(k => n(k)).map(k => estChip(k, n(k) + ' ' + estStatusTxt[k].toLowerCase())).join('') + '</div></div>' +
    '<div class="card" style="margin:0"><h3>Alertas de risco</h3>' + (alertas.length ? alertas.slice(0, 8).map(x => '<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><span style="color:var(--crit)" aria-hidden="true">⚠</span><span><b>' + esc(x.c.o.titulo) + ':</b> ' + esc(x.a) + '</span></div>').join('') : '<div class="muted" style="font-size:13px">Nenhum alerta no momento.</div>') + '</div></div>' +
    '<div class="cards">' + calc.map(c => estCard(c.o, c.k)).join('') + '</div>' + estRoteiro(calc, ano) +
    '<div class="card" style="margin-top:16px"><h3>Prioridades · ' + mesTitulo(mk) + (EST.mesAtual() === mk ? ', semana ' + sem : '') + '<a class="r" href="#/estrategia" style="font-size:12.5px">ver plano de ação</a></h3>' + (prio.length ? prio.map(a => estAcaoLinha(a, calc, true)).join('') : '<div class="muted">Nenhuma ação pendente para este período.</div>') + '</div>';
}

/* ---------- objetivos (detalhe com gráficos) ---------- */
function estMiniBarras(series, cor, fmt) { // series: [{rot, v, alvo}]
  const max = Math.max(1, ...series.map(s => Math.max(s.v || 0, s.alvo || 0))) * 1.08; const H = 120;
  return '<div style="display:grid;grid-template-columns:repeat(' + series.length + ',1fr);gap:4px;align-items:end;height:' + H + 'px;border-bottom:1px solid var(--line)">' + series.map(s =>
    '<div data-tip="' + esc(s.rot + ': ' + (s.v != null ? fmt(s.v) : '—') + (s.alvo != null ? ' · alvo ' + fmt(s.alvo) : '')) + '" style="position:relative;height:100%;display:flex;align-items:end;justify-content:center"><i style="width:60%;height:' + ((s.v || 0) / max * H) + 'px;background:' + (s.cor || cor) + ';border-radius:3px 3px 0 0;opacity:' + (s.fut ? .35 : 1) + '"></i>' +
    (s.alvo != null ? '<span style="position:absolute;left:10%;right:10%;bottom:' + (s.alvo / max * H) + 'px;border-top:2px solid var(--navy)"></span>' : '') + '</div>').join('') + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(' + series.length + ',1fr);gap:4px;font-size:11px;text-align:center" class="muted">' + series.map(s => '<span>' + esc(s.rot) + '</span>').join('') + '</div>';
}
function estMarcos(k) {
  return '<div style="display:grid;grid-template-columns:repeat(' + (k.marcos.length > 4 ? 4 : k.marcos.length) + ',1fr);gap:8px;margin-top:10px">' + k.marcos.map(m => { const feito = m.feito || (m.real != null && m.meta != null && (k === null ? false : m.real >= m.meta));
    return '<div style="padding:10px;border:1px solid var(--line);border-radius:10px;font-size:12.5px"><div style="font-weight:700">' + esc(m.nome) + '</div><div class="muted">até ' + ddmmaa(estAddDias(m.fim, -1)) + '</div>' + (m.meta != null ? '<div>meta ' + brl0(m.meta) + (m.real != null ? ' · real ' + brl0(m.real) : '') + '</div>' : '') + (m.feito ? '<div style="color:var(--good);font-weight:600">✓ concluída</div>' : '') + '</div>'; }).join('') + '</div>';
}
const estAddDias = (d, n) => { const x = new Date(Date.parse(d + 'T12:00:00') + n * 864e5); return x.toISOString().slice(0, 10); };
function estObjetivos(calc) {
  return calc.map(({ o, k }) => {
    const cor = EST.COR[o.tipo]; let corpo = '';
    if (o.tipo === 'faturamento') {
      const P = MP.periodo('ano', o.ano); const F = MP.frentes();
      corpo = '<div class="kpis">' + kp('', 'Meta do ano', brl0(k.alvo), 'faturamento empresarial + renda pessoal') + kp('', 'Realizado', k.atual != null ? brl0(k.atual) : 'R$ 0', estPct(k.progresso, 1) + ' da meta') + kp(k.I.falta ? '' : 'good', 'Falta', brl0(k.I.falta || 0), '') + kp('', 'Projeção', k.I.proj != null ? brl0(k.I.proj) : '—', k.I.mediaNec != null ? 'média necessária ' + brl0(k.I.mediaNec) + '/dia' : '') + '</div>' +
        '<h4>Metas intermediárias (trimestres)</h4>' + estMiniBarras(k.marcos.map(m => ({ rot: m.nome, v: m.real || 0, alvo: m.meta, fut: m.real == null })), cor, brl0) +
        '<p class="muted" style="font-size:12.5px">Detalhe por fonte de faturamento em <a href="#/faturamento">Metas de faturamento</a>.</p>';
    } else if (o.tipo === 'despesas') {
      corpo = '<div class="kpis">' + kp('', 'Valor de referência', k.ref != null ? brl0(k.ref) + '/mês' : 'A definir', o.config && o.config.referencia != null ? 'definido por você' : k.sugerida != null ? 'sugerido: média de ' + k.refSugeridaMeses.map(m => mesLabel(m).slice(0, 3)).join(', ') : '') +
        kp('', 'Alvo em dezembro', k.ref != null ? brl0(k.ref * (1 - k.pctR)) + '/mês' : '—', '−' + Math.round(k.pctR * 100) + '% da referência') + kp(k.reducaoAtual != null && k.reducaoAtual < 0 ? 'crit' : '', 'Redução atual', k.txtAtual, 'média dos últimos meses fechados') + kp('good', 'Economia efetiva', k.economia != null ? brl0(k.economia) : '—', 'acumulada no ano') + '</div>' +
        '<h4>Evolução mensal das contas × alvo</h4>' + estMiniBarras(k.meses.map(m => ({ rot: mesLabel(m.mk).slice(0, 3), v: m.real != null ? m.real : m.previsto, alvo: m.alvo, fut: m.real == null, cor: m.real != null && m.alvo != null && m.real > m.alvo ? '#ec4647' : cor })), cor, brl0) +
        '<p class="muted" style="font-size:12px">Colunas = contas do mês (claras = já lançadas para meses futuros) · linha = alvo do mês. Vermelho = acima do alvo. ' + (o.config && o.config.excluir_mercadoria ? 'Compras de mercadoria não entram. ' : '') + 'Escopo: ' + (o.config && o.config.escopo && o.config.escopo !== 'todas' ? esc(o.config.escopo) : 'todas as áreas') + '.</p>' +
        '<h4>Oportunidades de redução (maiores categorias)</h4><div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Categoria</th><th class="r">Média mensal</th><th class="r">Corte de ' + Math.round(k.pctR * 100) + '%</th><th class="r">Variação × referência</th></tr></thead><tbody>' +
        (k.oport.length ? k.oport.map(x => '<tr><td>' + esc(x.nome) + '</td><td class="r num">' + brl0(x.v) + '</td><td class="r num">' + brl0(x.corte) + '</td><td class="r num" style="color:' + (x.var > 0.05 ? 'var(--crit)' : x.var < -0.05 ? 'var(--good)' : 'inherit') + '">' + (x.var == null ? 'nova' : (x.var > 0 ? '▲ +' : x.var < 0 ? '▼ ' : '') + estPct(x.var)) + '</td></tr>').join('') : '<tr><td colspan="4" class="muted">Sem contas no período.</td></tr>') + '</tbody></table></div>';
    } else if (o.tipo === 'reserva') {
      const metaRes = (o.config && o.config.metas_economia || [])[0];
      const movs = (S.A.aportes || []).filter(a => metaRes && a.meta_id === metaRes && a.data && a.data.slice(0, 4) === String(o.ano)).sort((a, b) => b.data.localeCompare(a.data));
      const reg = '<div class="card" style="box-shadow:none;border:1px solid var(--line);margin:12px 0"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><b>Quanto você guardou</b><div class="muted" style="font-size:12.5px">Registre cada valor guardado (ou retirado). O saldo e o percentual se atualizam na hora.</div></div>' +
        (podeEditar() && metaRes ? '<div style="display:flex;gap:8px"><button class="btn sm good" data-a="estAporte" data-meta="' + metaRes + '" data-s="1">+ Registrar valor guardado</button><button class="btn sm" data-a="estAporte" data-meta="' + metaRes + '" data-s="-1">Registrar retirada</button></div>' : !metaRes ? '<span class="muted" style="font-size:12.5px">Vincule uma economia em Editar.</span>' : '') + '</div>' +
        (movs.length ? '<div style="margin-top:8px">' + movs.map(a => '<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><span>' + ddmmaa(a.data) + ' · ' + esc(a.descricao || '') + '</span><span style="display:flex;gap:8px;align-items:center"><b class="num" style="color:' + (a.valor < 0 ? 'var(--crit)' : 'var(--good)') + '">' + (a.valor < 0 ? '−' : '+') + brl(Math.abs(a.valor)) + '</b>' + (podeEditar() ? '<button class="btn xs ghost" data-a="estAporteEd" data-id="' + a.id + '">Editar</button>' : '') + '</span></div>').join('') + '</div>' : '<div class="muted" style="font-size:12.5px;margin-top:8px">Nenhum valor registrado em ' + o.ano + ' ainda.</div>') + '</div>';
      corpo = reg + '<div class="kpis">' + kp('', 'Saldo inicial', brl0(k.ini), o.config && o.config.saldo_inicial != null ? 'definido em Editar' : 'aportes da economia até 31/12/' + (o.ano - 1)) + kp('', 'Aportes no ano', brl0(k.aportesAno), '') + kp('good', 'Saldo acumulado', brl0(k.saldo), estPct(k.progresso, 1) + ' da meta') + kp('', 'Falta', brl0(k.restante), k.aporteNec != null && k.restante ? brl0(k.aporteNec) + '/mês em ' + k.mesesRest + ' mês(es)' : '') + '</div>' +
        '<h4>Saldo acumulado × trajetória</h4>' + estMiniBarras(k.meses.map(m => ({ rot: mesLabel(m.mk).slice(0, 3), v: m.mk < EST.mesAtual() || m.aporte ? m.saldo : null, alvo: m.esperado, fut: m.mk >= EST.mesAtual() })), cor, brl0) +
        '<p class="muted" style="font-size:12px">Colunas = saldo acumulado · linha = trajetória até a meta. Os aportes vêm de <a href="#/metas">Economias e metas</a>: ' + ((o.config && o.config.metas_economia || []).map(id => { const m = (S.A.metas || []).find(x => x.id === id); return m ? esc(m.nome) : ''; }).filter(Boolean).join(', ') || 'nenhuma economia vinculada') + '.</p>';
    } else {
      const ini = o.ano + '-01'; const meses = EST.meses(o.ano);
      corpo = '<div class="kpis">' + kp('', 'Etapas concluídas', k.feitas + ' de ' + k.total, estPct(k.progresso)) + kp(k.atrasadas.length ? 'crit' : '', 'Ações atrasadas', String(k.atrasadas.length), '') + kp('', 'Investimento previsto', k.inv != null ? brl0(k.inv) : 'A definir', 'orçado nas ações: ' + brl0(k.prev)) + kp('', 'Gasto realizado', brl0(k.realC), k.inv ? estPct(k.realC / k.inv) + ' do previsto' : '') + '</div>' +
        '<h4>Cronograma</h4><div style="overflow:auto"><div style="min-width:720px"><div style="display:grid;grid-template-columns:200px repeat(12,1fr);gap:2px;font-size:11px" class="muted"><span></span>' + meses.map(m => '<span style="text-align:center">' + mesLabel(m).slice(0, 3) + '</span>').join('') + '</div>' +
        k.etapas.map(e => { const a = Math.max(0, meses.indexOf(e.ini.slice(0, 7))); let b = meses.indexOf(e.fim.slice(0, 7)); if (b < 0) b = 11; if (e.fim.slice(8, 10) === '01' && b > a) b--;
          return '<div style="display:grid;grid-template-columns:200px repeat(12,1fr);gap:2px;align-items:center;margin:4px 0"><span style="font-size:12.5px">' + esc(e.nome) + '</span>' +
            '<div data-tip="' + esc(e.nome + ': ' + e.acoes.length + ' ação(ões), ' + e.acoes.filter(x => x.status === 'concluida').length + ' concluída(s)') + '" style="grid-column:' + (a + 2) + ' / ' + (b + 3) + ';height:14px;border-radius:4px;background:' + (e.feito ? 'var(--good)' : cor) + ';opacity:' + (e.feito ? 1 : .85) + '"></div></div>'; }).join('') + '</div></div>' +
        '<h4>Etapas e ações</h4>' + EST.acoes(o.id).map(a => estAcaoLinha(a, calc, false)).join('');
    }
    return '<div class="card" id="obj-' + o.id + '" style="margin-bottom:16px;border-left:4px solid ' + cor + '"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><div class="muted" style="font-size:12px">' + esc(EST.TIPO[o.tipo]) + ' · prazo ' + (o.prazo ? ddmmaa(o.prazo) : '—') + ' · responsável ' + esc(o.responsavel || '—') + '</div><h3 style="margin:2px 0">' + esc(o.titulo) + '</h3>' + (o.descricao ? '<div class="muted" style="font-size:13px">' + esc(o.descricao) + '</div>' : '') + '</div>' +
      '<div style="display:flex;gap:8px;align-items:flex-start">' + estChip(k.status, estStatusTxt[k.status]) + (podeEditar() ? '<button class="btn sm ghost" data-a="estEditObj" data-id="' + o.id + '">Editar</button>' : '') + '</div></div>' +
      (k.alertas.length ? '<div class="alertas" style="margin:10px 0">' + k.alertas.map(a => '<div class="al al-crit">' + esc(a) + '</div>').join('') + '</div>' : '') + corpo +
      (k.marcos && k.marcos.length && o.tipo !== 'projeto' && o.tipo !== 'faturamento' ? '<h4>Metas intermediárias</h4>' + estMarcos(k) : '') + '</div>';
  }).join('');
}

/* ---------- desdobramento 12/6/3 meses ---------- */
function estPlano(calc, ano) {
  const hz = S.ui.estHz || '3'; const ids = new Set(calc.map(c => c.o.id));
  const inicio = EST.mesAtual() < ano + '-01' ? ano + '-01' : EST.mesAtual() > ano + '-12' ? ano + '-12' : EST.mesAtual();
  const meses = hz === '12' ? EST.meses(ano) : Array.from({ length: +hz }, (_, i) => addMes(inicio, i)).filter(mk => mk.slice(0, 4) === String(ano));
  const fObj = S.ui.estObj || 'todos';
  const acoes = (S.A.oa || []).filter(a => ids.has(a.objetivo_id) && (fObj === 'todos' || a.objetivo_id === fObj));
  const sel = '<div class="filters" style="flex-wrap:wrap;gap:10px"><span class="lbl">Horizonte</span>' + [['12', '12 meses'], ['6', '6 meses'], ['3', '3 meses (semanas)']].map(([v, t]) => '<button class="btn sm' + (hz === v ? ' pri' : '') + '" data-a="estHz" data-v="' + v + '">' + t + '</button>').join('') +
    '<span class="lbl">Objetivo</span><select class="inp" style="width:auto" data-est-obj>' + [['todos', 'Todos']].concat(calc.map(c => [c.o.id, c.o.titulo])).map(([v, t]) => '<option value="' + v + '"' + (fObj === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></div>';
  const resumoObj = '<div class="cards" style="margin-bottom:12px">' + calc.filter(c => fObj === 'todos' || c.o.id === fObj).map(c => { const doH = acoes.filter(a => a.objetivo_id === c.o.id && meses.includes(a.competencia.slice(0, 7))); const f = doH.filter(a => a.status === 'concluida').length;
    return '<div class="card c3" style="padding:12px;border-top:3px solid ' + EST.COR[c.o.tipo] + '"><div style="font-weight:700;font-size:13px">' + esc(c.o.titulo) + '</div><div class="muted" style="font-size:12px;margin:4px 0">' + f + ' de ' + doH.length + ' ações no período · progresso do objetivo ' + estPct(c.k.progresso) + '</div>' + estBarra(doH.length ? f / doH.length : 0, EST.COR[c.o.tipo], 6) + (c.k.proxMarco ? '<div class="muted" style="font-size:12px;margin-top:6px">Próxima meta: ' + esc(c.k.proxMarco.nome) + '</div>' : '') + '</div>'; }).join('') + '</div>';
  let corpo;
  if (hz === '3') {
    corpo = meses.map(mk => { const doMes = acoes.filter(a => a.competencia.slice(0, 7) === mk);
      return '<div class="card" style="margin-bottom:12px"><h3>' + mesTitulo(mk) + '<span class="r muted" style="font-size:12.5px">' + doMes.filter(a => a.status === 'concluida').length + ' de ' + doMes.length + ' concluídas</span></h3>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">' + [1, 2, 3, 4, 5].map(w => { const l = doMes.filter(a => a.semana === w); if (!l.length && w === 5) return '';
          return '<div style="padding:10px;border:1px solid var(--line);border-radius:10px;background:' + (mk === EST.mesAtual() && w === estSemanaDe(S.hoje) ? 'var(--navy-soft)' : '#fff') + '"><div style="font-weight:700;font-size:12.5px;margin-bottom:4px">Semana ' + w + (mk === EST.mesAtual() && w === estSemanaDe(S.hoje) ? ' · atual' : '') + '</div>' + (l.length ? l.map(a => estAcaoLinha(a, calc, true)).join('') : '<div class="muted" style="font-size:12px">Sem prioridades.</div>') + '</div>'; }).join('') + '</div>' +
        (doMes.some(a => !a.semana) ? '<div style="margin-top:8px"><div class="muted" style="font-size:12.5px">Sem semana definida</div>' + doMes.filter(a => !a.semana).map(a => estAcaoLinha(a, calc, true)).join('') + '</div>' : '') + '</div>'; }).join('');
  } else {
    const grupos = hz === '12' ? [1, 2, 3, 4].map(q => ({ nome: q + 'º trimestre', meses: meses.slice((q - 1) * 3, q * 3) })) : [{ nome: 'Próximos 6 meses', meses }];
    corpo = grupos.map(g => '<h2 class="fat-h">' + g.nome + '</h2><div style="display:grid;grid-template-columns:repeat(' + g.meses.length + ',minmax(0,1fr));gap:10px;margin-bottom:14px" class="est-grid">' + g.meses.map(mk => { const doMes = acoes.filter(a => a.competencia.slice(0, 7) === mk);
      return '<div class="card" style="margin:0;padding:12px"><div style="font-weight:700;margin-bottom:6px">' + mesTitulo(mk) + ' <span class="muted" style="font-weight:400;font-size:12px">' + doMes.filter(a => a.status === 'concluida').length + '/' + doMes.length + '</span></div>' + (doMes.length ? doMes.map(a => estAcaoLinha(a, calc, fObj === 'todos')).join('') : '<div class="muted" style="font-size:12px">Sem ações.</div>') + '</div>'; }).join('') + '</div>').join('');
  }
  return sel + resumoObj + corpo;
}

/* ---------- edição ---------- */
function estAcaoForm(a, objId, preset) {
  const ano = EST.ano(); const objs = EST.objs(ano); const novo = !a;
  a = a || Object.assign({ objetivo_id: objId || (objs[0] || {}).id, competencia: (EST.mesAtual() < ano + '-01' ? ano + '-01' : EST.mesAtual()) + '-01', prioridade: 'media', status: 'a_fazer', responsavel: (S.perfil && S.perfil.nome || '').split(' ')[0] }, preset || {});
  const sel = (id, ops, v) => '<select class="inp" id="' + id + '">' + ops.map(([k, t]) => '<option value="' + k + '"' + (String(v ?? '') === String(k) ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
  abrirModal(novo ? 'Nova ação' : 'Editar ação', '<form id="fEa"><div class="field"><label>Ação *</label><input class="inp" id="eaT" maxlength="160" required value="' + esc(a.titulo || '') + '"></div>' +
    '<div class="grid2"><div class="field"><label>Objetivo</label>' + sel('eaO', objs.map(o => [o.id, o.titulo]), a.objetivo_id) + '</div><div class="field"><label>Etapa (opcional)</label><input class="inp" id="eaE" maxlength="80" value="' + esc(a.etapa || '') + '"></div>' +
    '<div class="field"><label>Mês</label><input class="inp" type="month" id="eaM" required value="' + a.competencia.slice(0, 7) + '"></div><div class="field"><label>Semana do mês</label>' + sel('eaS', [['', 'Sem semana'], [1, 'Semana 1'], [2, 'Semana 2'], [3, 'Semana 3'], [4, 'Semana 4'], [5, 'Semana 5']], a.semana) + '</div>' +
    '<div class="field"><label>Prazo</label><input class="inp" type="date" id="eaP" value="' + esc(a.prazo || '') + '"></div><div class="field"><label>Prioridade</label>' + sel('eaPr', Object.entries(EST.PRIOR), a.prioridade) + '</div>' +
    '<div class="field"><label>Responsável</label><input class="inp" id="eaR" maxlength="60" value="' + esc(a.responsavel || '') + '"></div><div class="field"><label>Status</label>' + sel('eaSt', Object.entries(EST.STATUS), a.status) + '</div>' +
    '<div class="field"><label>Custo previsto (R$)</label><input class="inp num" id="eaCp" inputmode="decimal" value="' + valorInput(a.custo_previsto) + '"></div><div class="field"><label>Custo real (R$)</label><input class="inp num" id="eaCr" inputmode="decimal" value="' + valorInput(a.custo_real) + '"></div></div>' +
    '<div class="field"><label>Observações</label><input class="inp" id="eaOb" maxlength="500" value="' + esc(a.observacoes || '') + '"></div><div class="err" id="eaErr"></div>' +
    '<div class="mf">' + (!novo ? '<button type="button" class="btn danger" id="eaX">Excluir</button><span class="grow"></span>' : '') + '<button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="eaOk">Salvar</button></div></form>', {
    onMount: el => {
      $('#fEa', el).onsubmit = async e => { e.preventDefault(); const num = id => { const t = $(id).value.trim(); return t ? parseValor(t) : null; };
        const row = { titulo: $('#eaT').value.trim(), objetivo_id: $('#eaO').value, etapa: $('#eaE').value.trim() || null, competencia: $('#eaM').value + '-01', semana: $('#eaS').value ? +$('#eaS').value : null, prazo: $('#eaP').value || null, prioridade: $('#eaPr').value, responsavel: $('#eaR').value.trim() || null, status: $('#eaSt').value, custo_previsto: num('#eaCp'), custo_real: num('#eaCr'), observacoes: $('#eaOb').value.trim() || null };
        if (!row.titulo) return $('#eaErr').textContent = 'Descreva a ação.';
        if ([row.custo_previsto, row.custo_real].some(v => v != null && !(v >= 0))) return $('#eaErr').textContent = 'Custo inválido.';
        const o = objs.find(x => x.id === row.objetivo_id); row.espaco_id = o.espaco_id;
        try { await act(() => novo ? DB.insert('objetivo_acoes', row) : DB.update('objetivo_acoes', a.id, row), 'Ação salva.', $('#eaOk')); fecharModal(); } catch (err) { $('#eaErr').textContent = err.message; } };
      const x = $('#eaX', el); if (x) x.onclick = async () => { if (await confirmar('Excluir ação?', esc(a.titulo) + ' vai para a lixeira.', 'Excluir')) act(() => DB.update('objetivo_acoes', a.id, { excluido_em: new Date().toISOString() }), 'Ação excluída.'); };
    }
  });
}
function estObjForm(o) {
  const novo = !o; const ano = EST.ano();
  o = o || { ano, tipo: 'outro', status: 'ativo', config: {}, ordem: EST.objs(ano).length + 1, prazo: ano + '-12-31', responsavel: (S.perfil && S.perfil.nome || '').split(' ')[0] };
  const c = o.config || {}; const k = !novo ? estCalc(o) : null;
  const sel = (id, ops, v) => '<select class="inp" id="' + id + '">' + ops.map(([kk, t]) => '<option value="' + kk + '"' + (String(v ?? '') === String(kk) ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
  let extra = '';
  if (o.tipo === 'despesas') extra = '<h4 style="margin:12px 0 4px">Indicador de despesas</h4><div class="grid2"><div class="field"><label>Valor de referência (R$/mês)</label><input class="inp num" id="ocRef" inputmode="decimal" value="' + valorInput(c.referencia) + '" placeholder="' + (k && k.sugerida != null ? 'sugerido ' + valorInput(k.sugerida) : '') + '"><small class="muted">Em branco = média dos 3 últimos meses antes do ano' + (k && k.sugerida != null ? ' (' + brl0(k.sugerida) + ')' : '') + '</small></div>' +
    '<div class="field"><label>Redução desejada (%)</label><input class="inp num" id="ocPct" inputmode="decimal" value="' + (c.reducao_pct || 20) + '"></div>' +
    '<div class="field"><label>Escopo</label>' + sel('ocEsc', [['todas', 'Todas as áreas']].concat(S.espacos.map(e => [e.slug, e.nome])), c.escopo || 'todas') + '</div><div class="field"><label>Compras de mercadoria</label>' + sel('ocMerc', [['1', 'Não contam (recomendado)'], ['0', 'Contam']], c.excluir_mercadoria === false ? '0' : '1') + '</div></div>';
  if (o.tipo === 'reserva') extra = '<h4 style="margin:12px 0 4px">Indicador da reserva</h4><div class="field"><label>Economias que formam a reserva</label>' + ((S.A.metas || []).length ? (S.A.metas || []).map(m => '<label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" data-oc-meta="' + m.id + '"' + ((c.metas_economia || []).includes(m.id) ? ' checked' : '') + '> ' + esc(m.nome) + ' <span class="muted">(' + esc(espNome(m.espaco_id)) + ')</span></label>').join('') : '<div class="muted">Nenhuma economia cadastrada em Economias e metas.</div>') + '</div>' +
    '<div class="field"><label>Saldo inicial (R$)</label><input class="inp num" id="ocIni" inputmode="decimal" value="' + valorInput(c.saldo_inicial) + '" placeholder="em branco = aportes antes do ano"></div>';
  if (o.tipo === 'projeto') extra = '<h4 style="margin:12px 0 4px">Orçamento do projeto</h4><div class="field"><label>Investimento previsto (R$)</label><input class="inp num" id="ocInv" inputmode="decimal" value="' + valorInput(c.investimento_previsto) + '"></div>';
  abrirModal(novo ? 'Novo objetivo' : 'Editar objetivo', '<form id="fOb"><div class="field"><label>Objetivo *</label><input class="inp" id="obT" maxlength="120" required value="' + esc(o.titulo || '') + '"></div>' +
    '<div class="field"><label>Descrição</label><textarea class="inp" id="obD" maxlength="1000" rows="2">' + esc(o.descricao || '') + '</textarea></div>' +
    '<div class="grid2">' + (novo ? '<div class="field"><label>Tipo</label>' + sel('obTp', Object.entries(EST.TIPO), o.tipo) + '</div><div class="field"><label>Área</label>' + sel('obEsp', S.espacos.map(e => [e.id, e.nome]), (S.espacos.find(e => e.slug === 'casa') || {}).id) + '</div>' : '') +
    '<div class="field"><label>Prazo</label><input class="inp" type="date" id="obP" value="' + esc(o.prazo || '') + '"></div><div class="field"><label>Responsável</label><input class="inp" id="obR" maxlength="60" value="' + esc(o.responsavel || '') + '"></div>' +
    '<div class="field"><label>Valor-alvo (R$)</label><input class="inp num" id="obV" inputmode="decimal" value="' + valorInput(o.valor_meta) + '"' + (o.tipo === 'despesas' || o.tipo === 'projeto' ? ' placeholder="não se aplica"' : '') + '></div><div class="field"><label>Situação</label>' + sel('obSt', [['ativo', 'Ativo'], ['pausado', 'Pausado'], ['concluido', 'Concluído']], o.status) + '</div></div>' +
    extra + '<div class="err" id="obErr"></div><div class="mf">' + (!novo ? '<button type="button" class="btn danger" id="obX">Excluir</button><span class="grow"></span>' : '') + '<button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="obOk">Salvar</button></div></form>', {
    onMount: el => {
      $('#fOb', el).onsubmit = async e => { e.preventDefault(); const num = id => { const x = $(id); if (!x) return undefined; const t = x.value.trim(); return t ? parseValor(t) : null; };
        const cfg = Object.assign({}, c);
        if (o.tipo === 'despesas') { cfg.referencia = num('#ocRef'); cfg.reducao_pct = num('#ocPct') || 20; cfg.escopo = $('#ocEsc').value; cfg.excluir_mercadoria = $('#ocMerc').value === '1'; if (!(cfg.reducao_pct > 0 && cfg.reducao_pct < 100)) return $('#obErr').textContent = 'Redução deve ficar entre 0 e 100%.'; }
        if (o.tipo === 'reserva') { cfg.metas_economia = $$('[data-oc-meta]', el).filter(i => i.checked).map(i => i.dataset.ocMeta); cfg.saldo_inicial = num('#ocIni'); }
        if (o.tipo === 'projeto') cfg.investimento_previsto = num('#ocInv');
        const row = { titulo: $('#obT').value.trim(), descricao: $('#obD').value.trim() || null, prazo: $('#obP').value || null, responsavel: $('#obR').value.trim() || null, valor_meta: num('#obV'), status: $('#obSt').value, config: cfg };
        if (!row.titulo) return $('#obErr').textContent = 'Dê um nome ao objetivo.';
        if (novo) Object.assign(row, { tipo: $('#obTp').value, espaco_id: $('#obEsp').value, ano: o.ano, ordem: o.ordem });
        try { await act(() => novo ? DB.insert('objetivos', row) : DB.update('objetivos', o.id, row), 'Objetivo salvo.', $('#obOk')); fecharModal(); } catch (err) { $('#obErr').textContent = err.message; } };
      const x = $('#obX', el); if (x) x.onclick = async () => { if (await confirmar('Excluir objetivo?', esc(o.titulo) + ' vai para a lixeira. As ações dele deixam de aparecer.', 'Excluir')) act(() => DB.update('objetivos', o.id, { excluido_em: new Date().toISOString() }), 'Objetivo excluído.'); };
    }
  });
}
Object.assign(ACTIONS, {
  estAno: el => { S.ui.estAno = EST.ano() + (+el.dataset.v); render(); },
  estHz: el => { S.ui.estHz = el.dataset.v; render(); },
  estNovaAcao: () => estAcaoForm(null),
  estSugerir: el => estAcaoForm(null, el.dataset.obj, { titulo: el.dataset.t, prioridade: el.dataset.pr || 'media', etapa: el.dataset.etapa || null }),
  estNovoObj: () => estObjForm(null),
  estEditAcao: el => { const a = (S.A.oa || []).find(x => x.id === el.dataset.id); if (a) estAcaoForm(a); },
  estEditObj: el => { const o = (S.A.obj || []).find(x => x.id === el.dataset.id); if (o) estObjForm(o); },
  estAporte: el => formAporte(null, el.dataset.meta, +el.dataset.s),
  estAporteEd: el => { const a = (S.A.aportes || []).find(x => x.id === el.dataset.id); if (a) formAporte(a); },
  estFoco: el => { setTimeout(() => { const t = document.getElementById('obj-' + el.dataset.id); if (t) t.scrollIntoView({ behavior: 'smooth' }); }, 300); }
});
document.addEventListener('change', async ev => {
  const i = ev.target; if (!i.matches) return;
  if (i.matches('[data-est-obj]')) { S.ui.estObj = i.value; render(); return; }
  if (i.matches('[data-est-ok]')) { const a = (S.A.oa || []).find(x => x.id === i.dataset.estOk); if (!a) return;
    try { await act(() => DB.update('objetivo_acoes', a.id, { status: i.checked ? 'concluida' : 'a_fazer' }), i.checked ? 'Ação concluída.' : 'Ação reaberta.'); } catch (e) { i.checked = !i.checked; } }
});

/* ---------- Visão executiva no Dashboard (Visão geral) ---------- */
function estResumoDash() {
  if (S.objErro || !(S.A.obj || []).length) return '';
  const ano = EST.ano(); const objs = EST.objs(ano); if (!objs.length) return '';
  const calc = objs.map(o => ({ o, k: estCalc(o) })); const alertas = calc.reduce((t, c) => t + c.k.alertas.length, 0);
  return '<div class="card" style="margin-top:16px"><h3>Objetivos estratégicos ' + ano + (alertas ? ' <span style="color:var(--crit);font-size:12.5px;font-weight:600">⚠ ' + alertas + ' alerta(s)</span>' : '') + '<a class="r" href="#/estrategia" style="font-size:12.5px">visão executiva</a></h3>' +
    calc.map(({ o, k }) => '<div style="display:grid;grid-template-columns:minmax(140px,1.2fr) 2fr 90px auto;gap:10px;align-items:center;padding:6px 0;font-size:13px"><span><b>' + esc(o.titulo) + '</b><br><span class="muted" style="font-size:12px">' + esc(k.txtAtual) + ' de ' + esc(k.txtAlvo) + '</span></span>' + estBarra(k.progresso, EST.COR[o.tipo], 8) + '<span class="num" style="text-align:right;font-weight:700">' + estPct(k.progresso) + '</span>' + estChip(k.status, estStatusTxt[k.status]) + '</div>').join('') + '</div>';
}
const estPainelHtml = PAGES.painel.html;
PAGES.painel.html = function () { const h = estPainelHtml.apply(this, arguments); return S.esp === 'todos' ? h + estResumoDash() : h; };

/* ---------- visuais da visão executiva: anel, curva plano × realizado e roteiro do ano ---------- */
function estAnel(p, cor, tam) {
  const t = tam || 92, r = t / 2 - 8, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0));
  return '<svg width="' + t + '" height="' + t + '" viewBox="0 0 ' + t + ' ' + t + '" role="img" aria-label="Progresso ' + estPct(p) + '" style="flex:none">' +
    '<circle cx="' + t / 2 + '" cy="' + t / 2 + '" r="' + r + '" fill="none" stroke="var(--chart-track)" stroke-width="9"/>' +
    (v <= 0 ? '' : '<circle cx="' + t / 2 + '" cy="' + t / 2 + '" r="' + r + '" fill="none" stroke="' + cor + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (c * v).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + t / 2 + ' ' + t / 2 + ')"/>') +
    '<text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" font-size="' + (t / 4.6).toFixed(0) + '" font-weight="800" fill="var(--navy)">' + (p == null ? '—' : estPct(p)) + '</text></svg>';
}
// série mensal do objetivo: plano (meta acumulada/alvo/trajetória) × realizado
function estSerie(o, k) {
  const meses = EST.meses(o.ano), atual = EST.mesAtual();
  if (o.tipo === 'faturamento') {
    const F = MP.frentes(); let ap = 0, ar = 0; const plan = [], real = [];
    meses.forEach(mk => { ap += soma(F.map(f => MP.metaMes(f, mk) || 0)); plan.push(ap);
      if (mk <= atual) { ar += soma(F.map(f => MP.realMes(f, mk) || 0)); real.push(ar); } else real.push(null); });
    return { plan, real, rotPlan: 'meta acumulada', rotReal: 'realizado acumulado', fmt: brl0 };
  }
  if (o.tipo === 'despesas') return { plan: k.meses.map(m => m.alvo), real: k.meses.map(m => m.real), rotPlan: 'alvo do mês', rotReal: 'contas do mês', fmt: brl0 };
  if (o.tipo === 'reserva') return { plan: k.meses.map(m => m.esperado), real: k.meses.map(m => m.mk <= atual ? m.saldo : null), rotPlan: 'trajetória', rotReal: 'saldo guardado', fmt: brl0 };
  const ac = EST.acoes(o.id); let a = 0; const plan = meses.map(mk => (a += ac.filter(x => x.competencia.slice(0, 7) === mk).length));
  const feitas = ac.filter(x => x.status === 'concluida').length;
  return { plan, real: meses.map(mk => mk === atual ? feitas : null), rotPlan: 'ações previstas (acum.)', rotReal: 'concluídas', fmt: v => Math.round(v) + ' ações' };
}
function estCurva(o, k, cor) {
  const s = estSerie(o, k); const W = 300, H = 74, pad = 4;
  const vals = s.plan.concat(s.real).filter(v => v != null); if (!vals.length) return '';
  const max = Math.max(1, ...vals) * 1.05, x = i => pad + i * (W - 2 * pad) / 11, y = v => H - pad - v / max * (H - 2 * pad);
  const linha = (arr, extra) => { const pts = arr.map((v, i) => v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean); return pts.length > 1 ? '<polyline points="' + pts.join(' ') + '" fill="none" ' + extra + '/>' : ''; };
  const iHoje = EST.meses(o.ano).indexOf(EST.mesAtual());
  const ultReal = s.real.map((v, i) => [v, i]).filter(p => p[0] != null).pop();
  const tip = s.rotPlan + ' em dez: ' + s.fmt(s.plan[11] || 0) + (ultReal ? ' · ' + s.rotReal + ' (' + mesLabel(EST.meses(o.ano)[ultReal[1]]) + '): ' + s.fmt(ultReal[0]) : ' · ainda sem realizado');
  return '<div data-tip="' + esc(tip) + '" style="margin-top:10px"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(tip) + '">' +
    '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + (H - pad) + '" y2="' + (H - pad) + '" stroke="var(--line)"/>' +
    (iHoje >= 0 ? '<line x1="' + x(iHoje) + '" x2="' + x(iHoje) + '" y1="0" y2="' + H + '" stroke="#9aa6b8" stroke-dasharray="2 3"/>' : '') +
    linha(s.plan, 'stroke="var(--navy)" stroke-width="1.5" stroke-dasharray="4 3" opacity=".55"') + linha(s.real, 'stroke="' + cor + '" stroke-width="2.5" stroke-linejoin="round"') +
    (ultReal ? '<circle cx="' + x(ultReal[1]) + '" cy="' + y(ultReal[0]) + '" r="3.5" fill="' + cor + '" stroke="#fff" stroke-width="1.5"/>' : '') + '</svg>' +
    '<div style="display:flex;justify-content:space-between;font-size:11px" class="muted"><span>jan</span><span><i style="display:inline-block;width:12px;border-top:2px dashed var(--navy);opacity:.6;vertical-align:middle"></i> ' + s.rotPlan + ' &nbsp; <i style="display:inline-block;width:12px;border-top:2.5px solid ' + cor + ';vertical-align:middle"></i> ' + s.rotReal + '</span><span>dez</span></div></div>';
}
function estRoteiro(calc, ano) {
  const meses = EST.meses(ano); const pos = d => { const m = +d.slice(5, 7) - 1, dia = +d.slice(8, 10); return Math.max(0, Math.min(100, (m + (dia - 1) / 30) / 12 * 100)); };
  const hoje = S.hoje.slice(0, 4) === String(ano) ? pos(S.hoje) : S.hoje < ano + '-01-01' ? null : 100;
  const linha = ({ o, k }) => { const cor = EST.COR[o.tipo];
    const marcos = (k.marcos || []).filter(m => m.fim && m.fim.slice(0, 4) <= String(ano + 1)).map(m => { const fim = estAddDias(m.fim, -1); if (fim.slice(0, 4) !== String(ano)) return '';
      const feito = m.feito || (m.real != null && m.meta != null && (o.tipo === 'despesas' ? m.real <= m.meta : m.real >= m.meta));
      const tip = m.nome + ' · até ' + ddmmaa(fim) + (m.meta != null ? ' · meta ' + brl0(m.meta) : '') + (m.real != null ? ' · real ' + brl0(m.real) : '') + (feito ? ' · atingida' : '');
      return '<span data-tip="' + esc(tip) + '" style="position:absolute;left:calc(' + pos(fim) + '% - 7px);top:3px;width:14px;height:14px;transform:rotate(45deg);border-radius:3px;background:' + (feito ? cor : '#fff') + ';border:2.5px solid ' + cor + '"></span>'; }).join('');
    const prazo = o.prazo && o.prazo.slice(0, 4) === String(ano) ? '<span data-tip="' + esc('Prazo final: ' + ddmmaa(o.prazo)) + '" style="position:absolute;left:calc(' + pos(o.prazo) + '% - 1px);top:-2px;height:24px;border-left:3px solid var(--navy)"></span>' : '';
    return '<div style="display:grid;grid-template-columns:190px 1fr 60px;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)"><div style="font-size:13px"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:' + cor + ';margin-right:6px"></i><b>' + esc(o.titulo) + '</b></div>' +
      '<div style="position:relative;height:20px"><div style="position:absolute;left:0;right:0;top:9px;height:2px;background:var(--line)"></div><div style="position:absolute;left:0;top:7px;height:6px;border-radius:3px;background:' + cor + ';opacity:.35;width:' + Math.min(100, (k.progresso || 0) * 100) + '%"></div>' + marcos + prazo + '</div>' +
      '<div class="num" style="text-align:right;font-weight:700;font-size:13px">' + estPct(k.progresso) + '</div></div>'; };
  return '<div class="card" style="margin-top:16px"><h3 style="margin-bottom:2px">Roteiro de ' + ano + '</h3><div class="muted" style="font-size:12.5px;margin-bottom:8px">◆ metas intermediárias (cheio = atingida) · barra fina = progresso · traço escuro = prazo final' + (hoje != null ? ' · linha pontilhada = hoje' : '') + '. Passe o mouse para ver os valores.</div>' +
    '<div style="display:grid;grid-template-columns:190px 1fr 60px;gap:12px;font-size:11px" class="muted"><span></span><div style="display:grid;grid-template-columns:repeat(12,1fr)">' + meses.map(m => '<span style="text-align:center">' + mesLabel(m).slice(0, 3) + '</span>').join('') + '</div><span></span></div>' +
    '<div style="position:relative">' + calc.map(linha).join('') + (hoje != null ? '<div style="position:absolute;top:0;bottom:0;left:calc(202px + (100% - 274px) * ' + (hoje / 100).toFixed(4) + ');border-left:2px dotted #9aa6b8;pointer-events:none"></div>' : '') + '</div></div>';
}


/* ---------- Rotina e dicas: método de acompanhamento e ideias de ações (com números reais) ---------- */
function estRotina(calc, ano) {
  const mesBase = EST.mesAtual() < ano + '-01' ? ano + '-01' : EST.mesAtual();
  const doMes = (S.A.oa || []).filter(a => calc.some(c => c.o.id === a.objetivo_id) && a.competencia.slice(0, 7) === mesBase);
  const atrasadas = (S.A.oa || []).filter(a => calc.some(c => c.o.id === a.objetivo_id) && a.status !== 'concluida' && a.prazo && a.prazo < S.hoje).length;
  const semResp = (S.A.oa || []).filter(a => calc.some(c => c.o.id === a.objetivo_id) && !a.responsavel).length;
  const saude = '<div class="kpis">' + kp('', 'Ações de ' + mesTitulo(mesBase), String(doMes.length), doMes.filter(a => a.status === 'concluida').length + ' concluída(s)') + kp(atrasadas ? 'crit' : 'good', 'Ações atrasadas', String(atrasadas), atrasadas ? 'replaneje ou quebre em partes menores' : 'nenhuma') +
    kp(semResp ? 'warn' : 'good', 'Ações sem responsável', String(semResp), semResp ? 'toda ação precisa de um dono' : 'todas com dono') + kp('', 'Objetivos em risco', String(calc.filter(c => c.k.status === 'risco').length), 'defina 1 ação corretiva para cada') + '</div>';
  const passo = (n, t, quando, itens) => '<div class="card c4" style="border-top:3px solid var(--navy)"><div class="muted" style="font-size:12px">' + quando + '</div><h3 style="margin:2px 0 8px">' + n + '. ' + t + '</h3><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.6">' + itens.map(i => '<li>' + i + '</li>').join('') + '</ul></div>';
  const rotina = '<h2 class="fat-h" style="margin-top:6px">Rotina recomendada</h2><div class="cards">' +
    passo(1, 'Prioridades da semana', 'Toda segunda-feira · 15 minutos', ['Abra o <b>Plano de ação → 3 meses</b> e veja a semana atual.', 'Escolha no máximo <b>3 ações</b> para a semana (as de prioridade alta primeiro).', 'Na sexta, marque o que foi concluído e passe o resto para a semana seguinte.']) +
    passo(2, 'Fechamento do mês', 'Primeira semana do mês · 30 minutos', ['Lance o realizado do <b>Hub</b> e da <b>renda pessoal</b> em Metas de faturamento.', 'Registre o <b>valor guardado</b> na reserva.', 'Confira as contas do mês e veja os alertas em <b>Economias e metas → Objetivos</b>.', 'Para cada objetivo em atenção ou em risco, crie <b>1 ação corretiva</b>.']) +
    passo(3, 'Revisão trimestral', 'Março, junho, setembro e dezembro · 1 hora', ['Compare o realizado com as <b>metas intermediárias</b> do roteiro.', 'Ajuste o plano dos próximos 3 meses: o que manter, cortar ou acelerar.', 'Reveja as metas por fonte se alguma estiver muito acima ou abaixo.']) + '</div>' +
    '<div class="card" style="margin-top:12px"><h3>Como escrever uma boa ação</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;font-size:13px">' +
    [['Começa com um verbo', '"Negociar o contrato de internet", e não "Internet".'], ['Cabe em uma semana', 'Se for maior, quebre em etapas (pesquisar, decidir, executar).'], ['Tem dono e prazo', 'Um responsável e uma data. Sem isso, ninguém faz.'], ['Mexe no número', 'Pergunte: que indicador essa ação move? Se nenhum, talvez não seja prioridade.']].map(([t, d]) => '<div style="padding:10px;border:1px solid var(--line);border-radius:10px"><b>' + t + '</b><div class="muted">' + d + '</div></div>').join('') + '</div></div>';
  // ideias por objetivo, com números reais
  const btn = (o, t, pr, etapa) => podeEditar() ? '<button class="btn xs" data-a="estSugerir" data-obj="' + o.id + '" data-t="' + esc(t) + '" data-pr="' + (pr || 'media') + '"' + (etapa ? ' data-etapa="' + esc(etapa) + '"' : '') + '>+ Adicionar ao plano</button>' : '';
  const ideia = (o, t, porque, pr, etapa) => '<div style="display:flex;gap:10px;align-items:flex-start;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><div style="min-width:0"><div style="font-size:13.5px">' + esc(t) + '</div>' + (porque ? '<div class="muted" style="font-size:12px">' + porque + '</div>' : '') + '</div>' + btn(o, t, pr, etapa) + '</div>';
  const blocos = calc.map(({ o, k }) => {
    const cor = EST.COR[o.tipo]; let l = [];
    if (o.tipo === 'faturamento') {
      const F = typeof MP !== 'undefined' ? MP.frentes() : [];
      F.forEach(f => { const m = MP.metaMes(f, ano + '-01'); if (m) l.push([f.nome + ': acompanhar a meta semanal de ' + brl0(m / 4.3), 'Meta mensal de ' + brl0(m) + ' ÷ 4,3 semanas. Olhar toda segunda no painel de metas.', 'alta']); });
      l.push(['Bravinhos: campanha de volta às aulas (janeiro e fevereiro)', 'Período forte para moda infantil; ajuda a frente de menor faturamento a ganhar tração.', 'alta']);
      l.push(['Bravus: reativar clientes que não compram há mais de 90 dias (WhatsApp)', 'Cliente que já comprou custa menos para trazer de volta do que um novo.', 'media']);
      l.push(['Hub: prospectar 5 empresas por mês para locação de salas', 'A meta de ' + brl0(MP.metaMes(F.find(f => f.k === 'hub') || F[0], ano + '-01') || 0) + '/mês depende de ocupação recorrente; contratos mensais dão previsibilidade.', 'media']);
    } else if (o.tipo === 'despesas') {
      (k.oport || []).filter(x => x.nome !== 'Sem categoria').slice(0, 3).forEach(x => l.push(['Revisar ' + x.nome + ' (média de ' + brl0(x.v) + '/mês): meta de corte de ' + brl0(x.corte), 'Uma das maiores categorias de contas' + (x.var > 0.05 ? ', e subiu ' + estPct(x.var) + ' em relação à referência.' : '.'), 'alta']));
      l.push(['Listar todas as assinaturas e serviços recorrentes e cancelar os que não usa', 'Cortes pequenos e permanentes somam rápido na economia do ano.', 'media']);
      l.push(['Pedir 3 orçamentos antes de renovar qualquer contrato', 'Concorrência na renovação costuma reduzir o preço.', 'baixa']);
      if (k.ref == null) l.unshift(['Definir o valor de referência das contas mensais', 'Sem referência, o sistema não consegue medir os 20% de redução.', 'alta']);
    } else if (o.tipo === 'reserva') {
      const nec = k.aporteNec || 0;
      l.push(['Programar transferência automática de ' + brl0(nec) + ' no dia em que o dinheiro entra', 'É o aporte necessário por mês para chegar a ' + brl0(+o.valor_meta) + ' em dezembro. Guardar primeiro, gastar depois.', 'alta']);
      l.push(['Deixar a reserva em uma conta separada, com resgate fácil e rendimento diário', 'Separada da conta do dia a dia, ela não é gasta sem querer.', 'alta']);
      l.push(['Direcionar para a reserva toda economia obtida no objetivo de despesas', 'Os dois objetivos se reforçam: o que deixa de ser gasto vira reserva.', 'media']);
    } else {
      l.push(['Montar uma tabela comparativa dos pontos: aluguel, m², fluxo de pessoas, estacionamento e concorrência', 'Facilita escolher com números, e não só pela impressão da visita.', 'alta', '1. Pesquisa de localização']);
      l.push(['Calcular quanto a loja precisa vender a mais por mês para pagar o novo aluguel', 'Use a margem de contribuição da tela Vendas: aumento de custo fixo ÷ margem = venda extra necessária.', 'alta', '2. Viabilidade']);
      l.push(['Negociar carência de aluguel durante a reforma', 'Reduz o investimento inicial enquanto a loja ainda não vende no novo ponto.', 'media', '4. Contrato']);
      l.push(['Separar um capital de giro de pelo menos 2 meses de custos fixos para a mudança', 'As vendas costumam cair nas primeiras semanas em um endereço novo.', 'media', '3. Orçamento e investimento']);
    }
    return '<div class="card c6" style="border-top:3px solid ' + cor + '"><h3 style="margin-bottom:4px">' + esc(o.titulo) + '</h3><div class="muted" style="font-size:12px;margin-bottom:4px">' + estChip(k.status, estStatusTxt[k.status]) + ' · progresso ' + estPct(k.progresso) + '</div>' + l.map(x => ideia(o, x[0], x[1], x[2], x[3])).join('') + '</div>';
  }).join('');
  return saude + rotina + '<h2 class="fat-h" style="margin-top:16px">Ideias de ações por objetivo</h2><p class="muted" style="font-size:12.5px;margin-top:-4px">Sugestões para começar, com base nos números atuais. Adicione ao plano as que fizerem sentido e ajuste mês, semana e responsável.</p><div class="cards">' + blocos + '</div>';
}
