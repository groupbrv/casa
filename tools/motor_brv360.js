/* ===== BRV360 • regras de comissão por loja (aprovadas pelo proprietário em 25/12/2026) =====
   Substituem as funções de mesmo nome do Wilma na geração do motor (tools/montar_motor.py).
   Cada loja tem:
     - faturamento mínimo da LOJA no mês que libera a comissão (0 = sempre liberada);
     - tabela de faixas própria (% da meta → % de comissão).
   Cada vendedora tem uma meta por loja. Em cada loja: se a loja passou do mínimo, a faixa sai
   de quanto ela atingiu da meta dela ali, e o % incide sobre o que ela vendeu naquela loja.
   O faturamento da loja segue a mesma regra das vendas (recebido na hora, fiado quando pago,
   devoluções abatidas no mês) e soma todas as vendas da loja, com ou sem vendedor.
   Vale a partir de REGRA_LOJA_DESDE; meses anteriores continuam com o cálculo original do Wilma
   (meta única, vendas das duas lojas somadas).
   Dados antigos continuam válidos: faixas únicas valem para as duas lojas, e a meta única
   de uma pessoa vale para a loja principal dela. */
function folhaRegras_() {
  const r = pget_('WILMA_FOLHA_REGRAS', null) || {};
  const ord = function (fx) { return fx.slice().sort(function (a, b) { return a.de - b.de; }); };
  const base = ord(r.faixas && r.faixas.length ? r.faixas : FAIXAS_ATING_PADRAO);
  const lojas = {};
  ['bravus', 'bravinhos'].forEach(function (code) {
    const x = (r.lojas || {})[code] || {};
    lojas[code] = { minimo: Math.max(0, Math.round(Number(x.minimo) || 0)), faixas: x.faixas && x.faixas.length ? ord(x.faixas) : base };
  });
  return { faixas: base, lojas: lojas };
}
/** Meta da pessoa numa loja: meta do mês (por loja) > meta do cadastro (por loja) > meta única antiga (loja principal). */
function metaLoja_(emp, mes, code) {
  const m = mes.metas[emp.id];
  if (m !== undefined && m !== null && typeof m === 'object') { if (m[code] !== undefined && m[code] !== null) return Math.round(m[code]); }
  else if (m !== undefined && m !== null) return code === emp.loja ? Math.round(m) : 0;
  if (emp.metas && emp.metas[code] !== undefined && emp.metas[code] !== null) return Math.round(emp.metas[code]);
  return code === emp.loja ? Math.round(emp.meta || 0) : 0;
}
const REGRA_LOJA_DESDE = '2026-12';
function fatLoja_(b) { let t = 0; Object.keys(b.by).forEach(function (k) { t += b.by[k].base; }); return Math.max(0, t); }
function calcEmp_(emp, comp, mes, regras, bases) {
  if (comp < REGRA_LOJA_DESDE) {
    const metas = {}; Object.keys(mes.metas).forEach(function (k) { const v = mes.metas[k]; metas[k] = v && typeof v === 'object' ? Object.keys(v).reduce(function (t, c) { return t + (+v[c] || 0); }, 0) : v; });
    return calcEmpWilma_(emp, comp, Object.assign({}, mes, { metas: metas }), { faixas: regras.faixas }, bases);
  }
  const lanc = mes.lanc[emp.id] || {};
  const dias = diasMes_(emp, comp);
  const salarioMes = Math.round(emp.salario * dias / 30);
  const faltas = Number(lanc.faltas) || 0, dsr = Number(lanc.dsr) || 0;
  const descFaltas = Math.round(emp.salario / 30 * (faltas + dsr));
  const porLoja = []; let base = 0, metaTot = 0, comissao = 0; let prox = null;
  Object.keys(bases).forEach(function (code) {
    const sid = (emp.vend || {})[code]; if (!sid) return;
    const R = (regras.lojas || {})[code] || { minimo: 0, faixas: regras.faixas };
    const fat = fatLoja_(bases[code]);
    const b = bases[code].by[sid] || { vendas: 0, pecas: 0, vendido: 0, fiadoRecebido: 0, devolucoes: 0, base: 0, linhas: [] };
    const bl = Math.max(0, b.base);
    const meta = metaLoja_(emp, mes, code);
    const liberado = fat >= R.minimo;
    const ating = meta > 0 ? bl / meta * 100 : 0;
    const pct = emp.comissiona && meta > 0 && liberado ? pctAting_(R.faixas, ating) : 0;
    const com = Math.round(bl * pct / 100);
    const pf = R.faixas.find(function (f) { return f.de > ating + 1e-9; });
    const proxL = emp.comissiona && meta > 0 && pf ? { de: pf.de, pct: pf.pct, falta: Math.max(0, Math.round(meta * pf.de / 100) - bl) } : null;
    porLoja.push({ loja: code, id: sid, vendas: b.vendas, pecas: b.pecas || 0, vendido: b.vendido, fiadoRecebido: b.fiadoRecebido, devolucoes: b.devolucoes, base: b.base,
      meta: meta, ating: ating, pct: pct, comissao: com, fatLoja: fat, minimo: R.minimo, liberado: liberado, faltaLiberar: liberado ? 0 : R.minimo - fat, proxFaixa: proxL,
      linhas: b.linhas.map(function (l) { return [l.t, l.no, l.tipo, l.valor, l.cliente]; }) });
    base += bl; metaTot += meta; comissao += com;
    if (proxL && liberado && (!prox || code === emp.loja)) prox = Object.assign({ loja: code }, proxL);
  });
  const ating = metaTot > 0 ? base / metaTot * 100 : 0;
  const pctCom = base > 0 ? Math.round(comissao / base * 10000) / 100 : 0;
  const bonus = (lanc.extras || []).filter(function (x) { return x.tipo === '+'; });
  const outros = (lanc.extras || []).filter(function (x) { return x.tipo === '-'; });
  const adiant = lanc.adiant || [];
  const totBonus = sum_(bonus, function (x) { return x.valor; }), totOutros = sum_(outros, function (x) { return x.valor; }), totAdiant = sum_(adiant, function (x) { return x.valor; });
  const bruto = Math.max(0, salarioMes - descFaltas + comissao + totBonus);
  const inssCalc = inss_(bruto);
  const inss = lanc.inss !== undefined && lanc.inss !== null ? Math.round(lanc.inss) : inssCalc;
  const ir = irrf_(bruto, inss, emp.dependentes);
  const irrf = lanc.irrf !== undefined && lanc.irrf !== null ? Math.round(lanc.irrf) : ir.valor;
  const aPagar = bruto - inss - irrf - totAdiant - totOutros;
  return { id: emp.id, nome: emp.nome, cargo: emp.cargo, loja: emp.loja, salario: emp.salario, dias: dias, salarioMes: salarioMes, faltas: faltas, dsr: dsr, descFaltas: descFaltas,
    porLoja: porLoja, base: base, meta: metaTot, ating: ating, pctCom: pctCom, comissiona: !!emp.comissiona, comissao: comissao, proxFaixa: prox, regraPorLoja: true,
    bonus: bonus, outros: outros, adiant: adiant, totBonus: totBonus, totOutros: totOutros, totAdiant: totAdiant,
    bruto: bruto, inss: inss, inssCalc: inssCalc, inssManual: inss !== inssCalc, irrf: irrf, irrfCalc: ir.valor, irrfManual: irrf !== ir.valor, ir: ir, dependentes: emp.dependentes || 0,
    fgts: Math.round(bruto * 0.08), aPagar: aPagar, desligamento: emp.desligamento || '', admissao: emp.admissao || '' };
}
/** Regras por loja: { lojas: { bravus: { minimo: 'R$', faixas: [{de, pct}] }, bravinhos: {...} } } */
function saveFolhaRegras(token, d) {
  const me = guard_(token, true);
  const errors = []; const novo = { lojas: {} };
  ['bravus', 'bravinhos'].forEach(function (code) {
    const x = (d && d.lojas || {})[code]; if (!x) return;
    const nm = code === 'bravus' ? 'Bravus' : 'Bravinhos';
    const minimo = centsIn_(x.minimo); if (minimo !== null && (isNaN(minimo) || minimo < 0 || minimo > 1e10)) errors.push(nm + ': faturamento mínimo inválido.');
    const fx = (x.faixas || []).map(function (f) { return { de: Number(String(f.de).replace(',', '.')), pct: Number(String(f.pct).replace(',', '.')) }; });
    if (!fx.length) errors.push(nm + ': informe ao menos uma faixa.');
    fx.forEach(function (f, i) { if (!isFinite(f.de) || f.de < 0 || f.de > 1000) errors.push(nm + ', faixa ' + (i + 1) + ': % da meta inválido.'); if (!isFinite(f.pct) || f.pct < 0 || f.pct > 30) errors.push(nm + ', faixa ' + (i + 1) + ': comissão de 0% a 30%.'); });
    if (fx.length && !fx.some(function (f) { return f.de === 0; })) errors.push(nm + ': a primeira faixa precisa começar em 0% da meta.');
    novo.lojas[code] = { minimo: minimo || 0, faixas: fx.sort(function (a, b) { return a.de - b.de; }) };
  });
  if (!Object.keys(novo.lojas).length) errors.push('Nada para salvar.');
  if (errors.length) return { ok: false, errors: errors };
  return withLock_(function () {
    const atual = pget_('WILMA_FOLHA_REGRAS', null) || {};
    const r = { faixas: atual.faixas || FAIXAS_ATING_PADRAO, lojas: Object.assign({}, atual.lojas || {}, novo.lojas) };
    pput_('WILMA_FOLHA_REGRAS', r); __me = me; hist_('Regras de comissão por loja alteradas', Object.keys(novo.lojas).join(', '));
    return { ok: true };
  });
}
/** Metas do mês por loja para uma pessoa: { bravus: 'R$', bravinhos: 'R$' } (vazio = usa a do cadastro). */
function saveFolhaMetas(token, comp, id, metas) {
  const me = guard_(token);
  if (!compOk_(comp)) return { ok: false, errors: ['Mês inválido.'] };
  return withLock_(function () {
    const m = folhaAberta_(comp); const emp = equipe_().find(function (e) { return e.id === id; });
    if (!emp) return { ok: false, errors: ['Pessoa não encontrada.'] };
    const errors = []; const o = {};
    ['bravus', 'bravinhos'].forEach(function (code) { if (!metas || !(code in metas)) return; const v = centsIn_(metas[code]); if (v === null) return; if (isNaN(v) || v < 0) errors.push('Meta da ' + (code === 'bravus' ? 'Bravus' : 'Bravinhos') + ' inválida.'); else o[code] = v; });
    if (errors.length) return { ok: false, errors: errors };
    if (Object.keys(o).length) m.metas[id] = o; else delete m.metas[id];
    folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — metas por loja', compLabel_(comp) + ' • ' + id);
    return { ok: true };
  });
}
/** Cadastro de funcionário (como no Wilma) + meta padrão por loja: d.metas = { bravus: 'R$', bravinhos: 'R$' }. */
function saveEquipe(token, d) {
  const me = guard_(token);
  const errors = [];
  const nome = str_(d && d.nome).slice(0, 40); if (!nome) errors.push('Informe o nome.');
  const salario = centsIn_(d.salario); if (salario === null || isNaN(salario) || salario <= 0) errors.push('Informe o salário (carteira).');
  const metas = {};
  ['bravus', 'bravinhos'].forEach(function (code) { const v = centsIn_(d.metas && d.metas[code]); if (v === null) return; if (isNaN(v) || v < 0) errors.push('Meta padrão da ' + (code === 'bravus' ? 'Bravus' : 'Bravinhos') + ' inválida.'); else metas[code] = v; });
  if (d.admissao && !dataOk_(d.admissao)) errors.push('Data de admissão inválida.');
  if (d.desligamento && !dataOk_(d.desligamento)) errors.push('Data de desligamento inválida.');
  if (d.admissao && d.desligamento && d.desligamento < d.admissao) errors.push('O desligamento não pode ser antes da admissão.');
  const dep = Math.max(0, Math.min(20, Number(d.dependentes) || 0));
  if (errors.length) return { ok: false, errors: errors };
  return withLock_(function () {
    const L = equipe_(); const i = d.id ? L.findIndex(function (x) { return x.id === d.id; }) : -1;
    const row = i >= 0 ? L[i] : { id: 'F' + Date.now().toString(36), criadoEm: Date.now() };
    const loja = str_(d.loja);
    Object.assign(row, { nome: nome, cargo: str_(d.cargo).slice(0, 30), loja: loja, salario: salario, metas: metas, meta: metas[loja] || 0, admissao: str_(d.admissao), desligamento: str_(d.desligamento),
      dependentes: dep, comissiona: d.comissiona !== false, ativo: d.ativo !== false, vend: { bravus: str_(d.vend && d.vend.bravus).toLowerCase(), bravinhos: str_(d.vend && d.vend.bravinhos).toLowerCase() } });
    if (i >= 0) L[i] = row; else L.push(row);
    pput_('WILMA_EQUIPE', L);
    __me = me; hist_(i >= 0 ? 'Funcionário alterado' : 'Funcionário incluído', nome);
    return { ok: true, id: row.id };
  });
}
