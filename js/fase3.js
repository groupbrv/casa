/* BRV360 • Fase 3: Orçamento por categoria e simuladores.
   Orçamento: limite mensal por categoria; realizado = contas da área com competência no mês
   (pagas + em aberto, sem as canceladas). Simuladores não gravam nada. */

const ORC = {
  lista: () => (S.esp === 'todos' ? (S.A.orc || []) : (S.A.orc || []).filter(o => o.espaco_id === S.esp)),
  ativoNo: (o, comp) => o.inicio.slice(0, 7) <= comp && (!o.fim || o.fim.slice(0, 7) >= comp),
  gastos(comp, espId) {
    const ls = (espId ? S.A.lanc.filter(l => l.espaco_id === espId) : S.A.lanc).filter(l => l.competencia && l.competencia.slice(0, 7) === comp && st(l).k !== 'cancelada');
    const por = {};
    ls.forEach(l => { const k = l.categoria_id || '_sem'; const g = por[k] = por[k] || { pago: 0, aberto: 0 }; if (ehPaga(l)) g.pago += valorEfetivo(l); else g.aberto += +l.valor; });
    return por;
  },
  catNome: id => { const c = (S.A.cad || []).find(x => x.id === id); return c ? c.nome : 'Sem categoria'; }
};

PAGES.orcamento = {
  html() {
    const comp = S.ui.orc || mesKey(S.hoje);
    const geral = S.esp === 'todos';
    const head = pageHead('Orçamento por categoria' + (geral ? '' : ' · ' + espNome(S.esp)), mesTitulo(comp) + ' · orçado × realizado', !geral && podeEditar() ? '<button class="btn pri" data-a="orcNovo">' + ic('mais') + 'Novo limite</button>' : '');
    if (S.orcErro) return head + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>O orçamento ainda não foi ativado no banco de dados.</div></div>';
    const nav = '<div class="filters"><span class="lbl">Mês</span><div class="mesnav"><button data-a="orcMes" data-v="-1" aria-label="Mês anterior">‹</button><span>' + mesTitulo(comp) + '</span><button data-a="orcMes" data-v="1" aria-label="Próximo mês">›</button></div></div>';
    const orcs = ORC.lista().filter(o => ORC.ativoNo(o, comp));
    if (geral) {
      const linhas = S.espacos.map(e => {
        const os = orcs.filter(o => o.espaco_id === e.id); const g = ORC.gastos(comp, e.id);
        const orc = soma(os, o => +o.valor_mensal), real = soma(os, o => { const x = g[o.categoria_id]; return x ? x.pago + x.aberto : 0; });
        return { e, orc, real, n: os.length, estour: os.filter(o => { const x = g[o.categoria_id]; return x && x.pago + x.aberto > +o.valor_mensal; }).length };
      });
      return head + nav + '<div class="tbl-wrap"><table class="tbl static"><thead><tr><th>Área</th><th class="r">Orçado</th><th class="r">Realizado nas categorias orçadas</th><th class="r">Uso</th><th>Acima do limite</th></tr></thead><tbody>' +
        linhas.map(x => '<tr><td>' + esc(x.e.nome) + '</td><td class="r num">' + (x.n ? brl(x.orc) : '<span class="muted">A configurar</span>') + '</td><td class="r num">' + (x.n ? brl(x.real) : '—') + '</td><td class="r num">' + (x.n && x.orc ? pct(x.real, x.orc) + '%' : '—') + '</td><td>' + (x.estour ? '<span class="pill p-atrasada"><i></i>' + x.estour + ' categoria(s)</span>' : x.n ? '<span class="pill p-paga"><i></i>Dentro</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>';
    }
    const g = ORC.gastos(comp, S.esp);
    const rows = orcs.map(o => { const x = g[o.categoria_id] || { pago: 0, aberto: 0 }; const tot = r2(x.pago + x.aberto); return { o, x, tot, disp: r2(+o.valor_mensal - tot), uso: +o.valor_mensal ? tot / +o.valor_mensal : 0 }; }).sort((a, b) => b.uso - a.uso);
    const orcadas = new Set(orcs.map(o => o.categoria_id));
    const sem = Object.entries(g).filter(([k]) => !orcadas.has(k)).map(([k, x]) => ({ nome: k === '_sem' ? 'Sem categoria' : ORC.catNome(k), tot: r2(x.pago + x.aberto) })).filter(x => x.tot > 0).sort((a, b) => b.tot - a.tot);
    const tOrc = soma(rows, r => +r.o.valor_mensal), tReal = soma(rows, r => r.tot);
    const acima = rows.filter(r => r.uso > 1);
    return head + nav +
      (acima.length ? '<div class="alertas" style="margin-bottom:14px">' + acima.map(r => '<div class="al al-crit"><b>' + esc(ORC.catNome(r.o.categoria_id)) + '</b> passou do limite em ' + brl(-r.disp) + ' (' + pct(r.tot, +r.o.valor_mensal) + '% do orçado).</div>').join('') + '</div>' : '') +
      '<div class="kpis">' + kp('', 'Orçado no mês', brl0(tOrc), rows.length + ' categoria(s) com limite') + kp(tReal > tOrc ? 'crit' : 'good', 'Realizado nessas categorias', brl0(tReal), tOrc ? pct(tReal, tOrc) + '% do orçado' : '', 'Realizado = contas da área com competência no mês, pagas e em aberto (canceladas ficam de fora).') +
      kp(tOrc - tReal < 0 ? 'crit' : '', 'Disponível', brl0(tOrc - tReal), '') + kp('', 'Fora do orçamento', brl0(soma(sem, x => x.tot)), sem.length + ' categoria(s) sem limite') + '</div>' +
      '<div class="tbl-wrap"><table class="tbl' + (podeEditar() ? '' : ' static') + '"><thead><tr><th>Categoria</th><th class="r">Orçado</th><th class="r">Pago</th><th class="r">Em aberto</th><th class="r">Disponível</th><th style="width:22%">Uso</th></tr></thead><tbody>' +
      (rows.length ? rows.map(r => { const cor = r.uso > 1 ? 'var(--crit)' : r.uso > 0.85 ? 'var(--warn)' : 'var(--good)';
        return '<tr' + (podeEditar() ? ' data-a="orcEditar" data-id="' + r.o.id + '"' : '') + '><td class="desc"><b>' + esc(ORC.catNome(r.o.categoria_id)) + '</b>' + (r.o.observacoes ? '<small>' + esc(r.o.observacoes) + '</small>' : '') + '</td><td class="r num">' + brl(r.o.valor_mensal) + '</td><td class="r num">' + brl(r.x.pago) + '</td><td class="r num">' + brl(r.x.aberto) + '</td><td class="r num" style="color:' + (r.disp < 0 ? 'var(--crit)' : 'inherit') + '">' + brl(r.disp) + '</td>' +
          '<td><div class="fat-bar" style="margin:0"><i style="width:' + Math.min(100, r.uso * 100).toFixed(1) + '%;background:' + cor + '"></i></div><small class="muted">' + Math.round(r.uso * 100) + '%</small></td></tr>'; }).join('')
        : '<tr><td colspan="6"><div class="empty" style="padding:16px"><b>Nenhum limite definido</b>' + (podeEditar() ? 'Clique em "Novo limite" para definir quanto pode ser gasto por categoria.' : '') + '</div></td></tr>') + '</tbody></table></div>' +
      (sem.length ? '<div class="card" style="margin-top:16px"><h3>Gastos em categorias sem limite</h3>' + hbars(sem.map(x => [x.nome, x.tot]), soma(sem, x => x.tot), 10) + '</div>' : '');
  }
};

function orcForm(o) {
  const novo = !o; o = o || { inicio: mesKey(S.hoje) + '-01' };
  const cats = S.cad.filter(c => c.tipo === 'categoria' && c.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  abrirModal(novo ? 'Novo limite de orçamento' : 'Editar limite · ' + esc(ORC.catNome(o.categoria_id)), '<form id="fOrc"><div class="field"><label>Categoria *</label><select class="inp" id="orcC" required' + (novo ? '' : ' disabled') + '><option value="">Escolha…</option>' + cats.map(c => '<option value="' + c.id + '"' + (c.id === o.categoria_id ? ' selected' : '') + '>' + esc(c.nome) + '</option>').join('') + '</select></div>' +
    '<div class="field"><label>Limite mensal (R$) *</label><input class="inp num" id="orcV" inputmode="decimal" required value="' + valorInput(o.valor_mensal) + '"></div>' +
    '<div class="grid2"><div class="field"><label>A partir de</label><input class="inp" id="orcI" type="month" required value="' + o.inicio.slice(0, 7) + '"></div><div class="field"><label>Até (opcional)</label><input class="inp" id="orcF" type="month" value="' + (o.fim ? o.fim.slice(0, 7) : '') + '"></div></div>' +
    '<div class="field"><label>Observações</label><input class="inp" id="orcO" maxlength="300" value="' + esc(o.observacoes || '') + '"></div><div class="err" id="orcErr"></div>' +
    '<div class="mf">' + (!novo ? '<button type="button" class="btn danger" id="orcX">Excluir</button><span class="grow"></span>' : '') + '<button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="orcS">Salvar</button></div></form>', {
    classe: 'sm', onMount: el => {
      $('#fOrc', el).onsubmit = async e => {
        e.preventDefault();
        const row = { valor_mensal: parseValor($('#orcV').value), inicio: $('#orcI').value + '-01', fim: $('#orcF').value ? $('#orcF').value + '-01' : null, observacoes: $('#orcO').value.trim() || null };
        if (!(row.valor_mensal > 0)) return $('#orcErr').textContent = 'Informe um limite maior que zero.';
        if (row.fim && row.fim < row.inicio) return $('#orcErr').textContent = 'O mês final não pode ser antes do inicial.';
        if (novo) { row.categoria_id = $('#orcC').value; row.espaco_id = S.esp; if (!row.categoria_id) return $('#orcErr').textContent = 'Escolha a categoria.';
          if (ORC.lista().some(x => x.categoria_id === row.categoria_id && (!x.fim || x.fim >= row.inicio) && (!row.fim || x.inicio <= row.fim))) return $('#orcErr').textContent = 'Já existe um limite para esta categoria nesse período. Edite o existente ou defina um mês final nele.'; }
        try { await act(() => novo ? DB.insert('orcamentos', row) : DB.update('orcamentos', o.id, row), 'Limite salvo.', $('#orcS')); fecharModal(); } catch (err) { $('#orcErr').textContent = err.message; }
      };
      const x = $('#orcX', el); if (x) x.onclick = async () => { if (await confirmar('Excluir limite?', 'O limite de <b>' + esc(ORC.catNome(o.categoria_id)) + '</b> vai para a lixeira.', 'Excluir')) act(() => DB.update('orcamentos', o.id, { excluido_em: new Date().toISOString() }), 'Limite excluído.'); };
    }
  });
}

/* ---------- simuladores (nada é gravado) ---------- */
const SIM = { aba: 'rent', rent: null, div: [{ nome: 'Dívida 1', saldo: '', juros: '', minimo: '' }], disp: '' };
function simRentPadrao() {
  // começa com os números reais da loja escolhida, se houver vendas
  const code = typeof lojaDoEsp === 'function' ? lojaDoEsp(S.esp) : null;
  if (code && typeof VD !== 'undefined' && VD.ok && VD.temDados[code]) {
    const r = vdPainel(code, mesKey(S.hoje)); if (r.p) { const p = r.p, k = p.kpis, pe = p.pe;
      const mb = k.faturamento ? k.lucroBruto / k.faturamento : 0; const varPct = Math.max(0, mb - (pe.mcPct || mb));
      return { fat: r2((pe.projecao || k.faturamento) / 100), mb: r2(mb * 100), cv: r2(varPct * 100), cf: r2(pe.custosFixos / 100), alvo: '', origem: (code === 'bravus' ? 'Bravus' : 'Bravinhos') + ' · projeção de ' + mesLabel(mesKey(S.hoje)) }; }
  }
  return { fat: '', mb: '', cv: '', cf: '', alvo: '', origem: '' };
}
function simRent() {
  const v = SIM.rent; const n = x => parseValor(String(x || '0'));
  const fat = n(v.fat), mb = n(v.mb) / 100, cv = n(v.cv) / 100, cf = n(v.cf), alvo = n(v.alvo);
  const mc = mb - cv; const lucro = fat * mc - cf;
  const pe = mc > 0 ? cf / mc : null; const nec = mc > 0 ? (cf + alvo) / mc : null;
  return { mc, lucro, ml: fat ? lucro / fat : null, pe, nec, seg: pe && fat ? (fat - pe) / fat : null };
}
function simDiv(ordem) {
  const ds = SIM.div.map((d, i) => ({ i, nome: d.nome || 'Dívida ' + (i + 1), saldo: parseValor(String(d.saldo || 0)), j: parseValor(String(d.juros || 0)) / 100, min: parseValor(String(d.minimo || 0)) })).filter(d => d.saldo > 0);
  const disp = parseValor(String(SIM.disp || 0));
  if (!ds.length || disp <= 0) return null;
  if (disp < soma(ds, d => d.min)) return { erro: 'O valor disponível por mês é menor que a soma das parcelas mínimas (' + brl(soma(ds, d => d.min)) + ').' };
  const ord = ds.slice().sort(ordem === 'juros' ? (a, b) => b.j - a.j || a.saldo - b.saldo : (a, b) => a.saldo - b.saldo || b.j - a.j);
  let mes = 0, juros = 0; const quitada = {};
  while (ord.some(d => d.saldo > 0.005) && mes < 600) {
    mes++; ord.forEach(d => { if (d.saldo > 0) { const jm = d.saldo * d.j; d.saldo += jm; juros += jm; } });
    let sobra = disp;
    ord.forEach(d => { if (d.saldo > 0) { const p = Math.min(d.saldo, d.min); d.saldo -= p; sobra -= p; } });
    for (const d of ord) { if (sobra <= 0) break; if (d.saldo > 0) { const p = Math.min(d.saldo, sobra); d.saldo -= p; sobra -= p; } }
    ord.forEach(d => { if (d.saldo <= 0.005 && !quitada[d.nome]) quitada[d.nome] = mes; });
  }
  return { meses: mes >= 600 ? null : mes, juros: r2(juros), ordem: ord.map(d => d.nome + ' (mês ' + (quitada[d.nome] || '—') + ')') };
}
PAGES.simuladores = {
  html() {
    SIM.aba = rota().sub === 'div' ? 'div' : 'rent';
    if (!SIM.rent) SIM.rent = simRentPadrao();
    const tabs = '<div class="tabs">' + [['rent', 'Rentabilidade'], ['div', 'Quitar dívidas']].map(([k, t]) => '<a href="#/simuladores/' + k + '" class="' + (SIM.aba === k ? 'on' : '') + '">' + t + '</a>').join('') + '</div>';
    const head = pageHead('Simuladores', 'Teste cenários sem alterar nenhum dado real');
    if (SIM.aba === 'rent') {
      const v = SIM.rent, R = simRent();
      const campo = (id, rot, dica) => '<div class="field"><label>' + rot + '</label><input class="inp num" data-sim="' + id + '" inputmode="decimal" value="' + esc(String(v[id] ?? '').replace('.', ',')) + '"' + (dica ? ' placeholder="' + dica + '"' : '') + '></div>';
      return head + tabs + '<div class="cards"><div class="card c6"><h3>Premissas' + (v.origem ? '<span class="r">' + esc(v.origem) + '</span>' : '') + '</h3>' +
        '<div class="grid2">' + campo('fat', 'Faturamento do mês (R$)') + campo('mb', 'Margem bruta (%)', 'ex.: 55') + '</div><div class="grid2">' + campo('cv', 'Outros custos variáveis (% do faturamento)', 'taxas, comissão, imposto') + campo('cf', 'Custos fixos do mês (R$)') + '</div>' + campo('alvo', 'Lucro desejado no mês (R$)', 'opcional') +
        '<button class="btn sm" data-a="simReal">Usar números reais da loja</button></div>' +
        '<div class="card c6"><h3>Resultado</h3><div class="mini"><div><small>Margem de contribuição</small><b class="num">' + pctTx(R.mc) + '</b></div><div><small>Lucro do mês</small><b class="num" style="color:' + (R.lucro >= 0 ? 'var(--good)' : 'var(--crit)') + '">' + brl0(R.lucro) + '</b></div><div><small>Margem líquida</small><b class="num">' + pctTx(R.ml) + '</b></div></div>' +
        '<div class="mini"><div><small>Ponto de equilíbrio</small><b class="num">' + (R.pe != null ? brl0(R.pe) : '—') + '</b></div><div><small>Margem de segurança</small><b class="num">' + pctTx(R.seg) + '</b></div><div><small>Faturamento p/ lucro desejado</small><b class="num">' + (R.nec != null ? brl0(R.nec) : '—') + '</b></div></div>' +
        '<p class="muted" style="font-size:12.5px;margin:8px 0 0">Margem de contribuição = margem bruta − outros custos variáveis. Equilíbrio = custos fixos ÷ margem de contribuição. Faturamento necessário = (custos fixos + lucro desejado) ÷ margem de contribuição.</p></div></div>';
    }
    const A = simDiv('juros'), B = simDiv('saldo');
    const res = (t, x) => '<div class="card c6"><h3>' + t + '</h3>' + (!x ? '<div class="empty" style="padding:14px">Preencha as dívidas e o valor disponível por mês.</div>' : x.erro ? '<div class="fat-aviso">' + esc(x.erro) + '</div>' :
      '<div class="mini"><div><small>Quitação total</small><b class="num">' + (x.meses ? x.meses + ' mês(es)' : 'mais de 50 anos') + '</b></div><div><small>Juros pagos</small><b class="num">' + brl0(x.juros) + '</b></div></div><div class="muted" style="font-size:12.5px">Ordem: ' + esc(x.ordem.join(' → ')) + '</div>') + '</div>';
    const eco = A && B && !A.erro && !B.erro ? B.juros - A.juros : null;
    return head + tabs + '<div class="card"><h3>Dívidas</h3><div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Nome</th><th class="r">Saldo devedor (R$)</th><th class="r">Juros ao mês (%)</th><th class="r">Parcela mínima (R$)</th><th></th></tr></thead><tbody>' +
      SIM.div.map((d, i) => '<tr><td><input class="inp" data-div="' + i + '" data-k="nome" value="' + esc(d.nome) + '"></td><td><input class="inp num" data-div="' + i + '" data-k="saldo" inputmode="decimal" value="' + esc(d.saldo) + '"></td><td><input class="inp num" data-div="' + i + '" data-k="juros" inputmode="decimal" value="' + esc(d.juros) + '"></td><td><input class="inp num" data-div="' + i + '" data-k="minimo" inputmode="decimal" value="' + esc(d.minimo) + '"></td><td class="acts">' + (SIM.div.length > 1 ? '<button class="btn xs ghost" data-a="simDivDel" data-i="' + i + '" aria-label="Remover">×</button>' : '') + '</td></tr>').join('') +
      '</tbody></table></div><div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin-top:10px"><button class="btn sm" data-a="simDivAdd">+ Dívida</button><div class="field" style="margin:0"><label>Disponível por mês para dívidas (R$)</label><input class="inp num" data-sim-disp="1" inputmode="decimal" value="' + esc(SIM.disp) + '"></div></div></div>' +
      '<div class="cards" style="margin-top:16px">' + res('Pagar primeiro os maiores juros', A) + res('Pagar primeiro as menores dívidas', B) + '</div>' +
      (eco != null ? '<p style="margin-top:10px">' + (eco > 0 ? 'Começando pelos maiores juros você economiza <b>' + brl0(eco) + '</b> em juros.' : eco < 0 ? 'Começando pelas menores dívidas você paga ' + brl0(-eco) + ' a menos de juros.' : 'As duas estratégias custam o mesmo em juros.') + ' Quitar as menores primeiro libera parcelas mais cedo, o que pode ajudar o caixa.</p>' : '');
  },
  mount() {
    $$('#page [data-sim]').forEach(i => i.addEventListener('change', () => { SIM.rent[i.dataset.sim] = i.value; SIM.rent.origem = ''; render(); }));
    $$('#page [data-div]').forEach(i => i.addEventListener('change', () => { SIM.div[+i.dataset.div][i.dataset.k] = i.value; render(); }));
    const d = $('#page [data-sim-disp]'); if (d) d.addEventListener('change', () => { SIM.disp = d.value; render(); });
    if (typeof vdCarregar === 'function' && !VD.ok && !VD.carregando && !VD.erro) vdCarregar().then(() => { if (rota().pg === 'simuladores' && SIM.rent && !SIM.rent.fat) { SIM.rent = simRentPadrao(); render(); } });
  }
};
Object.assign(ACTIONS, {
  orcMes: el => { S.ui.orc = addMes(S.ui.orc || mesKey(S.hoje), +el.dataset.v); render(); },
  orcNovo: () => { if (S.esp !== 'todos') orcForm(null); },
  orcEditar: el => { const o = (S.A.orc || []).find(x => x.id === el.dataset.id); if (o && podeEditar()) orcForm(o); },
  simReal: () => { const r = simRentPadrao(); if (!r.origem) toast('Escolha Bravus ou Bravinhos no menu de áreas para usar os números reais.', true); else { SIM.rent = r; render(); } },
  simDivAdd: () => { SIM.div.push({ nome: 'Dívida ' + (SIM.div.length + 1), saldo: '', juros: '', minimo: '' }); render(); },
  simDivDel: el => { SIM.div.splice(+el.dataset.i, 1); render(); }
});
