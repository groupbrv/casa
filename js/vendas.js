/* BRV360 • Vendas, resultado e equipe.
   Os números vêm do motor (js/motor.js), que reaproveita as regras do painel Wilma
   sobre o espelho das planilhas dos PDVs (tabela pdv_linhas). Valores do motor em centavos. */

const VD = { ok: false, carregando: null, carregadoEm: 0, erro: null, sync: null, params: {}, eq: [], lojas: [], cache: {} };
const Rc = c => brl((Number(c) || 0) / 100);
const Rc0 = c => brl0((Number(c) || 0) / 100);
const pctTx = (x, d = 1) => x == null || !isFinite(x) ? '—' : (x * 100).toFixed(d).replace('.', ',') + '%';
const LOJAS_PDV = ['bravus', 'bravinhos'];
const lojaDoEsp = id => { const e = S.espacos.find(x => x.id === id); return e && LOJAS_PDV.includes(e.slug) ? e.slug : null; };

async function vdCarregar(forcar) {
  if (!forcar && VD.ok && Date.now() - VD.carregadoEm < 5 * 60e3) return;
  if (VD.carregando) return VD.carregando;
  VD.carregando = (async () => {
    busy(true);
    try {
      const linhas = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await S.sb.from('pdv_linhas').select('espaco_id,aba,idx,dados').order('espaco_id').order('aba').order('idx').range(i, i + 999);
        if (error) throw traduz(error);
        linhas.push(...data); if (data.length < 1000) break;
      }
      const params = await DB.all('parametros');
      let eq = []; if (eAdmin()) { try { eq = await DB.all('equipe_dados'); } catch (e) { eq = []; } }
      let sync = null; try { sync = await DB.rpc('sync_situacao'); } catch (e) { sync = null; }
      VD.params = Object.fromEntries(params.map(p => [p.chave, p.dados || {}]));
      VD.eq = eq; VD.sync = sync;
      const grupo = VD.params.grupo || {};
      VD.lojas = (grupo.lojas || []).filter(L => LOJAS_PDV.includes(L.code));
      const porSlug = {}; S.espacos.forEach(e => { porSlug[e.id] = e.slug; });
      const dados = {};
      linhas.forEach(l => {
        const slug = porSlug[l.espaco_id]; const L = VD.lojas.find(x => x.code === slug); if (!L) return;
        const d = dados[L.id] = dados[L.id] || {}; (d[l.aba] = d[l.aba] || []).push(l.dados);
      });
      VD.temDados = Object.fromEntries(VD.lojas.map(L => [L.code, !!(dados[L.id] && dados[L.id].Vendas)]));
      MOTOR.carregar(dados, vdProps(), S.perfil && S.perfil.nome);
      VD.cache = {}; VD.ok = true; VD.erro = null; VD.carregadoEm = Date.now();
    } catch (e) { VD.ok = false; VD.erro = e.message || String(e); }
    finally { busy(false); VD.carregando = null; }
  })();
  return VD.carregando;
}
// Propriedades no formato que o motor (Wilma) espera
function vdProps() {
  const g = Object.assign({}, VD.params.grupo || {}); const lojas = g.lojas || [];
  delete g.lojas; delete g.custos_wilma; delete g.custos_fonte;
  const props = { WILMA_LOJAS: lojas, WILMA_PARAMS: { bravus: VD.params.bravus || {}, bravinhos: VD.params.bravinhos || {}, grupo: g }, WILMA_CUSTOS: vdCustos() };
  VD.eq.forEach(r => {
    const k = r.chave === 'equipe' ? 'WILMA_EQUIPE' : r.chave === 'folha_regras' ? 'WILMA_FOLHA_REGRAS' : r.chave.startsWith('ficha_') ? 'WILMA_FICHA_' + r.chave.slice(6) : 'WILMA_FOLHA_' + r.chave.slice(6);
    props[k] = r.dados;
  });
  return props;
}
// Custos fixos do ponto de equilíbrio: lista importada do Wilma (até a conferência) ou contas recorrentes fixas do BRV360
function vdCustos() {
  const g = VD.params.grupo || {};
  if ((g.custos_fonte || 'wilma') === 'wilma') return g.custos_wilma || [];
  const out = [];
  (S.A.rec || []).forEach(r => {
    const slug = (S.espacos.find(e => e.id === r.espaco_id) || {}).slug; if (!LOJAS_PDV.includes(slug) || !r.ativo) return;
    const t = (S.A.cad || []).find(c => c.id === r.tipo_id), cat = (S.A.cad || []).find(c => c.id === r.categoria_id);
    if (!t || t.natureza !== 'fixa' || (cat && /mercadoria/i.test(cat.nome))) return;
    const comp = /\[rateio\]/i.test(r.observacoes || '');
    out.push({ id: r.id, loja: comp ? 'compartilhado' : slug, item: r.descricao, valor: Math.round(+r.valor * 100), ini: r.inicio ? r.inicio.slice(0, 7) : '', fim: r.fim ? r.fim.slice(0, 7) : '' });
  });
  return out;
}
function vdPainel(code, comp) {
  const k = code + '|' + comp;
  if (!VD.cache[k]) { try { VD.cache[k] = { p: MOTOR.painel(code, comp, Date.now()) }; } catch (e) { VD.cache[k] = { erro: e.message }; } }
  return VD.cache[k];
}
async function vdSalvarEquipe(alteradas) {
  for (const [k, v] of Object.entries(alteradas)) {
    const chave = k === 'WILMA_EQUIPE' ? 'equipe' : k === 'WILMA_FOLHA_REGRAS' ? 'folha_regras' : k.startsWith('WILMA_FOLHA_') ? 'folha_' + k.slice(12) : k.startsWith('WILMA_FICHA_') ? 'ficha_' + k.slice(12) : null;
    if (!chave) continue;
    if (v === null) { const { error } = await S.sb.from('equipe_dados').delete().eq('chave', chave); if (error) throw traduz(error); }
    else { const { error } = await S.sb.from('equipe_dados').upsert({ chave, dados: v }); if (error) throw traduz(error); }
  }
}
async function vdAcao(nome, args, okMsg) {
  busy(true);
  try {
    const r = MOTOR.acao(nome, args);
    if (r.resultado && r.resultado.ok === false) throw new Error((r.resultado.errors || ['Não foi possível salvar.']).join(' '));
    await vdSalvarEquipe(r.alteradas);
    await vdCarregar(true); render(); if (okMsg) toast(okMsg);
    return true;
  } catch (e) { toast(e.message, true); return false; }
  finally { busy(false); }
}

/* ---------- realizado nas metas de faturamento ---------- */
FAT.realizado = (p, espId) => {
  if (!VD.ok) return null;
  const s = Date.parse(p.ini + 'T00:00:00-03:00'); if (s > Date.now()) return null;
  const fimK = addMes(p.ini.slice(0, 7), p.meses); const e = Math.min(Date.parse(fimK + '-01T00:00:00-03:00'), Date.now() + 864e5);
  const lojas = espId ? [lojaDoEsp(espId)].filter(Boolean) : LOJAS_PDV.filter(c => VD.temDados[c]);
  if (!lojas.length || lojas.some(c => !VD.temDados[c])) return null;
  try { return r2(soma(lojas.map(c => MOTOR.receita(c, s, e))) / 100); } catch (err) { return null; }
};
const fatMount = PAGES.faturamento.mount;
PAGES.faturamento.mount = function () { if (fatMount) fatMount(); if (!VD.ok && !VD.carregando && !S.mfErro) vdCarregar().then(() => { if (VD.ok && rota().pg === 'faturamento') render(); }); };

/* ---------- componentes ---------- */
const kp = (cls, l, v, s, info) => '<div class="kpi ' + cls + '"' + (info ? ' title="' + esc(info) + '"' : '') + '><div class="l">' + l + (info ? ' <span class="infoi" aria-label="' + esc(info) + '">ⓘ</span>' : '') + '</div><div class="v num">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
function vdSyncLinha() {
  const s = VD.sync; if (!s) return '';
  const ult = s.ultima || {};
  const txt = LOJAS_PDV.map(c => ult[c] ? (c === 'bravus' ? 'Bravus' : 'Bravinhos') + ' ' + new Date(ult[c]).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' }) : null).filter(Boolean).join(' · ');
  return '<span class="muted" style="font-size:12.5px">' + (txt ? 'Vendas atualizadas: ' + esc(txt) : 'Sincronização das vendas ainda não ativada') + '</span>';
}
function vdBlocoAtivar() {
  const s = VD.sync || {};
  if (s.registrada && s.ultima) return '';
  return '<div class="card" style="margin-bottom:16px"><h3>' + ic('alvo') + 'Ligar as vendas dos PDVs</h3><p class="muted" style="margin:0 0 10px;font-size:13.5px">As vendas chegam por uma rotina do Google que só lê as planilhas das lojas (nada muda nelas) e roda a cada 10 minutos. Dados de clientes e PINs não são enviados.</p>' +
    (s.janela_aberta_ate ? '<p style="margin:0 0 10px"><b>Registro aberto até ' + new Date(s.janela_aberta_ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' }) + '.</b> Agora execute a função <code>ativar</code> no projeto "BRV360 Sincronização".</p>' : '') +
    (eAdmin() ? '<button class="btn pri sm" data-a="vdAbrirRegistro">Abrir registro da sincronização (15 min)</button>' : '<p class="muted" style="font-size:13px">Peça a um administrador para ativar.</p>') + '</div>';
}
function vdPE(pe, nome) {
  if (!pe) return '';
  if (!pe.pe) return '<div class="card c6"><h3>Ponto de equilíbrio</h3><div class="empty" style="padding:16px"><b>' + (pe.custosFixos <= 0 ? 'A configurar' : 'Dados insuficientes') + '</b>' + (pe.custosFixos <= 0 ? 'Faltam os custos fixos de ' + esc(nome) + '.' : 'Ainda não há vendas suficientes para a margem de contribuição.') + '</div></div>';
  const p = Math.min(100, pe.realizado / pe.pe * 100);
  const cor = pe.realizado >= pe.pe ? 'var(--good)' : (pe.projecao && pe.projecao < pe.pe ? 'var(--crit)' : 'var(--warn)');
  const info = 'Ponto de equilíbrio = custos fixos ÷ % de margem de contribuição. Margem = vendas − custo das peças − imposto − taxas de cartão/Pix − custo por venda − comissões − cashback, calculada nos últimos ' + pe.janela.dias + ' dias.';
  return '<div class="card c6"><h3>Ponto de equilíbrio <span class="infoi" title="' + esc(info) + '">ⓘ</span><span class="r">' + (pe.parcial ? pe.diasRestantes + ' dia(s) restantes' : 'mês encerrado') + '</span></h3>' +
    '<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><div class="big num">' + Rc0(pe.pe) + '</div><span class="muted">' + (pe.atingidoEm ? '<b style="color:var(--good)">atingido em ' + pe.atingidoEm + '</b>' : 'faltam <b style="color:var(--ink)">' + Rc0(pe.falta) + '</b>') + '</span></div>' +
    '<div class="fat-bar" style="height:10px;margin:10px 0"><i style="width:' + p.toFixed(1) + '%;background:' + cor + '"></i></div>' +
    '<div class="mini"><div><small>Vendido</small><b class="num">' + Rc0(pe.realizado) + '</b></div><div><small>' + (pe.parcial ? 'Meta diária' : 'Resultado') + '</small><b class="num">' + (pe.parcial ? (pe.atingidoEm ? '—' : Rc0(pe.metaDiaria)) : Rc0(pe.lucro)) + '</b></div><div><small>Margem de contribuição</small><b class="num">' + pctTx(pe.mcPct) + '</b></div></div>' +
    '<div class="mini"><div><small>Custos fixos</small><b class="num">' + Rc0(pe.custosFixos) + '</b></div><div><small>' + (pe.parcial ? 'Projeção do mês' : 'Margem de segurança') + '</small><b class="num">' + (pe.parcial ? Rc0(pe.projecao) : pctTx(pe.margemSeguranca)) + '</b></div><div><small>Lucro ' + (pe.parcial ? 'projetado' : 'estimado') + '</small><b class="num" style="color:' + ((pe.lucro || 0) >= 0 ? 'var(--good)' : 'var(--crit)') + '">' + Rc0(pe.lucro) + '</b></div></div>' +
    (pe.faltando.length ? '<div class="fat-aviso">Para o cálculo ficar completo, falta informar: ' + esc(pe.faltando.join(', ')) + '.</div>' : '') +
    ((VD.params.grupo || {}).custos_fonte !== 'brv360' ? '<div class="fat-dica">Custos fixos: lista importada do Wilma (a conferir com as contas recorrentes do BRV360).</div>' : '') + '</div>';
}
function vdMeta(m) {
  if (!m || !m.loja) return '<div class="card c6"><h3>Meta do mês</h3><div class="empty" style="padding:16px"><b>A configurar</b>Defina a meta mensal da loja no PDV (Config › META_MENSAL_LOJA).</div></div>';
  const g = m.loja, pr = m.projecao || {};
  const p = g.mes.pct || 0;
  return '<div class="card c6"><h3>Meta do mês<span class="r">' + esc(m.label) + '</span></h3><div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><div class="big num">' + brl0(g.mes.vendido) + '</div><span class="muted">de ' + brl0(g.mes.meta) + ' · ' + pctTx(p, 0) + '</span></div>' +
    '<div class="fat-bar" style="height:10px;margin:10px 0"><i style="width:' + Math.min(100, p * 100).toFixed(1) + '%"></i></div>' +
    '<div class="mini">' + (g.hoje ? '<div><small>Meta de hoje</small><b class="num">' + brl0(g.hoje.meta) + '</b></div><div><small>Vendido hoje</small><b class="num">' + brl0(g.hoje.vendido) + '</b></div>' : '<div><small>Falta no mês</small><b class="num">' + brl0(g.mes.falta) + '</b></div><div><small>Semana</small><b class="num">' + (g.semana ? brl0(g.semana.vendido) + ' / ' + brl0(g.semana.meta) : '—') + '</b></div>') +
    '<div><small>Projeção</small><b class="num">' + (pr.valor != null ? brl0(pr.valor) : '—') + '</b></div></div>' +
    (m.feriados && m.feriados.length ? '<div class="fat-dica">Feriados considerados: ' + esc(m.feriados.map(f => f.data + ' ' + f.nome).join(' · ')) + '</div>' : '') + '</div>';
}
function vdAlertas(lista) {
  if (!lista || !lista.length) return '';
  const cor = { critico: 'crit', atencao: 'warn', info: 'info', ok: 'good' };
  return '<div class="card c12"><h3>O que precisa de atenção</h3><div class="alertas">' + lista.slice().sort((a, b) => ['critico', 'atencao', 'info', 'ok'].indexOf(a.nivel) - ['critico', 'atencao', 'info', 'ok'].indexOf(b.nivel)).map(a =>
    '<div class="al al-' + (cor[a.nivel] || 'info') + '"><b>' + esc(a.area) + '</b> ' + esc(a.texto) + '</div>').join('') + '</div></div>';
}
function vdLoja(code, comp) {
  const nome = code === 'bravus' ? 'Bravus' : 'Bravinhos';
  if (!VD.temDados[code]) return '<div class="tbl-wrap" style="margin-bottom:16px"><div class="empty"><b>Dados insuficientes</b>As vendas de ' + nome + ' ainda não chegaram ao BRV360.</div></div><div class="cards">' + vdConferenciaCard(code) + '</div>';
  const r = vdPainel(code, comp); if (r.erro) return '<div class="tbl-wrap"><div class="empty"><b>Não foi possível calcular</b>' + esc(r.erro) + '</div></div>';
  const p = r.p, k = p.kpis, a = p.anterior;
  const varr = (x, y) => y ? ((x - y) / Math.abs(y)) : null;
  const vf = varr(k.faturamento, a.faturamento);
  const dias = (p.serie || []).map((v, i) => ({ rot: (i === 0 || (i + 1) % 5 === 0) ? String(i + 1) : '', tip: String(i + 1).padStart(2, '0') + '/' + comp.slice(5) + '/' + comp.slice(0, 4), on: false, vals: [Math.max(0, (v || 0) / 100)] }));
  return '<div class="kpis">' +
    kp('good', '<i style="background:var(--good)"></i>Faturamento', Rc0(k.faturamento), (vf == null ? '' : (vf >= 0 ? '▲ ' : '▼ ') + pctTx(Math.abs(vf), 0) + ' vs. ' + esc(p.anteriorLabel)), 'Vendas concluídas − parte a receber (fiado) + fiado recebido no período − devoluções.') +
    kp('', 'Vendas', k.vendas, 'Ticket médio ' + Rc0(k.ticket)) +
    kp('', 'Peças por venda', k.pa.toFixed(2).replace('.', ','), k.pecas + ' peça(s) · preço médio ' + Rc0(k.precoMedio)) +
    kp(k.margemBruta < 0.35 ? 'warn' : '', 'Margem bruta', pctTx(k.margemBruta), 'Lucro bruto ' + Rc0(k.lucroBruto), 'Margem bruta = (faturamento − custo das peças) ÷ faturamento.') +
    '</div><div class="cards">' + vdMeta(p.metas) + vdPE(p.pe, nome) + vdAlertas(p.alertas) +
    '<div class="card c12 vd-chart"><h3>Faturamento por dia<span class="r">' + esc(p.label) + '</span></h3>' + colunas(dias, [{ k: 'a', nome: 'Faturamento' }], { rotulo: false }) + '</div>' +
    '<div class="card c4"><h3>Por categoria</h3>' + hbars(p.categorias.map(c => [c.cat, c.receita / 100]), k.faturamento / 100, 8) + '</div>' +
    '<div class="card c4"><h3>Por forma de pagamento</h3>' + hbars(p.formas.map(f => [f.forma, f.valor / 100]), soma(p.formas, f => f.valor) / 100, 8) + '</div>' +
    '<div class="card c4"><h3>Por canal</h3>' + hbars(p.canais.map(c => [c.canal, c.total / 100]), soma(p.canais, c => c.total) / 100, 8) + '</div>' +
    '<div class="card c12"><h3>Equipe no mês</h3><div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Vendedor</th><th class="r">Vendas</th><th class="r">Total</th><th class="r">Ticket</th><th class="r">Peças/venda</th><th class="r">Desconto</th></tr></thead><tbody>' +
    (p.equipe.length ? p.equipe.map(e => '<tr><td>' + esc(e.nome) + '</td><td class="r num">' + e.vendas + '</td><td class="r num">' + Rc0(e.total) + '</td><td class="r num">' + Rc0(e.ticket) + '</td><td class="r num">' + e.pa.toFixed(2).replace('.', ',') + '</td><td class="r num">' + pctTx(e.descPct) + '</td></tr>').join('') : '<tr><td colspan="6" class="muted">Sem vendas no mês.</td></tr>') + '</tbody></table></div></div>' +
    (p.receber && p.receber.total ? '<div class="card c6"><h3>A receber (fiado)</h3><div class="big num">' + Rc0(p.receber.total) + '</div><div class="muted" style="font-size:13px">' + p.receber.qtd + ' venda(s) · ' + Rc0(p.receber.vencido) + ' há mais de ' + p.receber.dias + ' dias</div></div>' : '') +
    vdConferenciaCard(code) +
    '<div class="card c6"><h3>Estoque</h3><div class="mini"><div><small>A custo</small><b class="num">' + Rc0(p.estoque.valorCusto) + '</b></div><div><small>Valor de venda</small><b class="num">' + Rc0(p.estoque.valorVenda) + '</b></div><div><small>Cobertura</small><b class="num">' + (p.estoque.cobertura != null ? p.estoque.cobertura + ' dias' : '—') + '</b></div></div><div class="muted" style="font-size:12.5px">' + p.estoque.pecas + ' peça(s) · parado há ' + p.estoque.paradoDias + '+ dias: ' + Rc0(p.estoque.parado.valorCusto) + ' a custo</div></div>' +
    '</div>';
}
function vdConsolidado(comp) {
  const ps = LOJAS_PDV.filter(c => VD.temDados[c]).map(c => ({ c, r: vdPainel(c, comp) })).filter(x => x.r.p);
  if (!ps.length) return '<div class="tbl-wrap"><div class="empty"><b>Dados insuficientes</b>As vendas das lojas ainda não chegaram ao BRV360.</div></div>';
  const T = f => soma(ps, x => f(x.r.p));
  const fat = T(p => p.kpis.faturamento), vendas = T(p => p.kpis.vendas), lb = T(p => p.kpis.lucroBruto);
  const cf = T(p => p.pe.custosFixos);
  const base = T(p => p.pe.janela.receita), mcV = soma(ps, x => (x.r.p.pe.mcPct || 0) * x.r.p.pe.janela.receita);
  const mcMix = base > 0 ? mcV / base : null;
  const peCons = cf > 0 && mcMix > 0 ? Math.round(cf / mcMix) : null;
  const somaPE = ps.every(x => x.r.p.pe.pe) ? T(p => p.pe.pe) : null;
  return '<div class="kpis">' + kp('good', '<i style="background:var(--good)"></i>Faturamento das lojas', Rc0(fat), ps.map(x => (x.c === 'bravus' ? 'Bravus ' : 'Bravinhos ') + Rc0(x.r.p.kpis.faturamento)).join(' · ')) +
    kp('', 'Vendas', vendas, 'Ticket médio ' + Rc0(vendas ? fat / vendas : 0)) + kp('', 'Lucro bruto', Rc0(lb), 'Margem ' + pctTx(fat ? lb / fat : null)) +
    kp(peCons && fat >= peCons ? 'good' : 'warn', 'Equilíbrio consolidado', peCons ? Rc0(peCons) : 'A configurar', peCons ? (fat >= peCons ? 'atingido' : 'faltam ' + Rc0(peCons - fat)) + ' · soma dos equilíbrios ' + (somaPE ? Rc0(somaPE) : '—') : '', 'Equilíbrio consolidado = custos fixos das lojas ÷ margem de contribuição média ponderada pelo faturamento de cada loja (mix). É diferente da soma dos equilíbrios individuais.') +
    '</div><div class="cards">' + ps.map(x => vdPE(x.r.p.pe, x.c === 'bravus' ? 'Bravus' : 'Bravinhos').replace('<h3>Ponto de equilíbrio', '<h3>' + (x.c === 'bravus' ? 'Bravus' : 'Bravinhos') + ' · equilíbrio')).join('') +
    vdAlertas([].concat(...ps.map(x => x.r.p.alertas))) + '</div>';
}

PAGES.vendas = {
  html() {
    const comp = S.ui.vd || mesKey(S.hoje);
    const geral = S.esp === 'todos';
    const code = geral ? null : lojaDoEsp(S.esp);
    const head = pageHead('Vendas e resultado' + (geral ? '' : ' · ' + espNome(S.esp)), geral ? 'Bravus e Bravinhos juntas · ' + mesTitulo(comp) : mesTitulo(comp));
    if (!geral && !code) return head + '<div class="tbl-wrap"><div class="empty"><b>Sem vendas nesta área</b>Vendas e resultado são das lojas Bravus e Bravinhos. Escolha uma delas no menu de áreas.</div></div>';
    if (VD.erro) return head + '<div class="tbl-wrap"><div class="empty"><b>Não foi possível carregar as vendas</b>' + esc(VD.erro) + '<br><button class="btn sm" data-a="vdRecarregar">Tentar de novo</button></div></div>';
    if (!VD.ok) return head + '<div class="tbl-wrap"><div class="empty"><b>Carregando vendas…</b></div></div>';
    const nav = '<div class="mesnav"><button data-a="vdMes" data-v="-1" aria-label="Mês anterior">‹</button><span>' + mesTitulo(comp) + '</span><button data-a="vdMes" data-v="1" aria-label="Próximo mês"' + (comp >= mesKey(S.hoje) ? ' disabled' : '') + '>›</button></div>';
    return head + '<div class="filters"><span class="lbl">Mês</span>' + nav + vdSyncLinha() + '<button class="btn xs ghost" data-a="vdRecarregar" title="Atualizar">↻</button></div>' + vdBlocoAtivar() + (geral ? vdConsolidado(comp) : vdLoja(code, comp));
  },
  mount() { if (!VD.ok && !VD.carregando && !VD.erro) vdCarregar().then(() => { if (rota().pg === 'vendas') render(); }); }
};

/* ---------- equipe (pagamento do mês) ---------- */
PAGES.equipe = {
  html() {
    const comp = S.ui.eqm || mesKey(S.hoje);
    const head = pageHead('Pagamento da equipe', mesTitulo(comp) + ' · comissão calculada separadamente em cada loja');
    if (!eAdmin()) return head + '<div class="tbl-wrap"><div class="empty"><b>Acesso restrito</b>Salários e pagamentos da equipe são visíveis só para administradores.</div></div>';
    if (VD.erro) return head + '<div class="tbl-wrap"><div class="empty"><b>Não foi possível carregar</b>' + esc(VD.erro) + '</div></div>';
    if (!VD.ok) return head + '<div class="tbl-wrap"><div class="empty"><b>Carregando…</b></div></div>';
    if (!VD.eq.some(r => r.chave === 'equipe')) return head + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>A equipe ainda não foi importada para o BRV360.</div></div>';
    let F; try { F = MOTOR.equipe(comp); } catch (e) { return head + '<div class="tbl-wrap"><div class="empty"><b>Não foi possível calcular</b>' + esc(e.message) + '</div></div>'; }
    const nav = '<div class="mesnav"><button data-a="eqMes" data-v="-1" aria-label="Mês anterior">‹</button><span>' + mesTitulo(comp) + '</span><button data-a="eqMes" data-v="1"' + (comp >= mesKey(S.hoje) ? ' disabled' : '') + ' aria-label="Próximo mês">›</button></div>';
    const porLoja = comp >= '2026-12';
    const fx = porLoja ? LOJAS_PDV.map(c => { const R = (F.regras.lojas || {})[c]; return R ? EQ_NOME[c] + ': mínimo ' + (R.minimo ? Rc0(R.minimo) : 'sem mínimo') : ''; }).join(' · ')
      : (F.regras.faixas || []).map(f => f.de + '% da meta → ' + String(f.pct).replace('.', ',') + '%').join(' · ');
    return head + '<div class="filters"><span class="lbl">Mês</span>' + nav +
      '<span class="pill ' + (F.fechado ? 'p-paga' : 'p-hoje') + '"><i></i>' + (F.fechado ? 'Fechado em ' + new Date(F.fechado.em).toLocaleDateString('pt-BR') : 'Aberto (valores mudam com as vendas)') + '</span>' +
      (F.fechado ? (Object.values(F.linhas).some(l => l.pago) ? '' : '<button class="btn sm" data-a="eqReabrir">Reabrir mês</button>') : '<button class="btn pri sm" data-a="eqFechar">Fechar o mês</button>') + '<button class="btn sm" data-a="eqRegras">Regras de comissão</button></div>' +
      (porLoja ? eqResumoLojas(F) : '') +
      (F.erros.length ? '<div class="fat-aviso" style="margin-bottom:12px">' + esc(F.erros.join(' · ')) + '</div>' : '') +
      '<div class="kpis">' + kp('', 'Total a pagar', Rc0(F.tot.aPagar), F.linhas.length + ' pessoa(s)') + kp('good', 'Já pago', Rc0(F.tot.pago), '') + kp('', 'Comissões', Rc0(F.tot.comissao), 'Faixas: ' + esc(fx)) + kp('', 'Adiantamentos', Rc0(F.tot.adiant), 'INSS ' + Rc0(F.tot.inss) + ' · FGTS ' + Rc0(F.tot.fgts)) + '</div>' +
      '<div class="tbl-wrap"><table class="tbl static"><thead><tr><th>Pessoa</th><th>' + (porLoja ? 'Vendas, meta e comissão por loja' : 'Vendas (2 lojas) · meta · atingido') + '</th><th class="r">Comissão</th><th class="r">Salário do mês</th><th class="r">Adiant. / descontos</th><th class="r">INSS + IRRF</th><th class="r">A pagar</th><th></th></tr></thead><tbody>' +
      F.linhas.map(l => '<tr><td class="desc"><b>' + esc(l.nome) + '</b><small>' + esc(l.cargo || '') + (l.dias < 30 ? ' · ' + l.dias + ' dias' : '') + (l.desligamento ? ' · desligamento ' + ddmmaa(l.desligamento) : '') + '</small></td>' +
        '<td>' + (l.regraPorLoja ? eqLojasCel(l) : '<span class="num">' + Rc0(l.base) + '</span><small class="muted" style="display:block">meta ' + (l.meta ? Rc0(l.meta) + ' · ' + pctTx(l.ating / 100, 0) : '—') + '</small>') + '</td>' +
        '<td class="r num">' + Rc0(l.comissao) + '<small class="muted" style="display:block">' + (l.comissiona ? (l.regraPorLoja ? 'média ' : '') + String(l.pctCom).replace('.', ',') + '%' : 'não comissiona') + (!l.regraPorLoja && l.proxFaixa ? ' · faltam ' + Rc0(l.proxFaixa.falta) + ' p/ ' + String(l.proxFaixa.pct).replace('.', ',') + '%' : '') + '</small></td>' +
        '<td class="r num">' + Rc0(l.salarioMes - l.descFaltas) + '</td><td class="r num">' + Rc0(l.totAdiant + l.totOutros) + '</td><td class="r num">' + Rc0(l.inss + l.irrf) + '</td>' +
        '<td class="r num"><b>' + Rc0(l.aPagar) + '</b>' + (l.pago ? '<small style="display:block;color:var(--good)">pago ' + ddmmaa(l.pago.data) + '</small>' : '') + '</td>' +
        '<td class="acts">' + (F.fechado ? '<button class="btn xs" data-a="eqPago" data-id="' + esc(l.id) + '">' + (l.pago ? 'Desfazer' : 'Marcar pago') + '</button>' : '<button class="btn xs" data-a="eqLanc" data-id="' + esc(l.id) + '">Lançar</button>') + ' <button class="btn xs ghost" data-a="eqFicha" data-id="' + esc(l.id) + '">Ficha</button></td></tr>').join('') +
      '</tbody></table></div>' +
      '<p class="muted" style="font-size:12.5px;margin-top:10px">' + (porLoja ? 'Comissão por loja (desde dezembro de 2026): a loja precisa passar do faturamento mínimo para liberar a comissão; depois, a faixa de cada pessoa sai do quanto ela atingiu da própria meta naquela loja, e o % incide sobre o que ela vendeu ali.' : 'Mês anterior à regra por loja: comissão pela meta única, somando as vendas das duas lojas (regra do Wilma).') + ' Salário proporcional aos dias (mês de 30), INSS e IRRF pelas tabelas de 2026. O pagamento ainda não gera lançamento em Contas: a folha já existe como conta recorrente em algumas áreas e isso precisa ser conferido para não duplicar.</p>';
  },
  mount() { if (!VD.ok && !VD.carregando && !VD.erro) vdCarregar().then(() => { if (rota().pg === 'equipe') render(); }); }
};

const EQ_NOME = { bravus: 'Bravus', bravinhos: 'Bravinhos' };
const pctBr = n => String(Math.round(n * 10) / 10).replace('.', ',') + '%';
function eqResumoLojas(F) {
  // faturamento da loja no mês e se já passou do mínimo que libera a comissão
  const visto = {};
  F.linhas.forEach(l => (l.porLoja || []).forEach(p => { if (p.fatLoja !== undefined) visto[p.loja] = p; }));
  const itens = LOJAS_PDV.map(c => { const p = visto[c]; const R = (F.regras.lojas || {})[c] || {};
    if (!p) return '<div class="al al-info"><b>' + EQ_NOME[c] + '</b>: ninguém da equipe vende nesta loja.</div>';
    return '<div class="al ' + (p.liberado ? 'al-good' : 'al-crit') + '"><b>' + EQ_NOME[c] + '</b>: faturamento do mês ' + Rc0(p.fatLoja) + (R.minimo ? ' · mínimo ' + Rc0(R.minimo) + (p.liberado ? ' · comissão liberada' : ' · comissão bloqueada, faltam ' + Rc0(p.faltaLiberar)) : ' · sem faturamento mínimo definido') + '</div>'; });
  return '<div class="alertas" style="margin-bottom:12px">' + itens.join('') + '</div>';
}
function eqLojasCel(l) {
  if (!l.porLoja || !l.porLoja.length) return '<span class="muted">Sem vendedor ligado nas lojas</span>';
  return l.porLoja.map(p => '<div style="font-size:12.5px;line-height:1.5"><b>' + EQ_NOME[p.loja] + '</b> · vendeu <span class="num">' + Rc0(p.base) + '</span>' +
    (p.meta ? ' de ' + Rc0(p.meta) + ' (' + pctBr(p.ating) + ')' : ' · <span style="color:var(--warn)">sem meta</span>') +
    (!p.liberado ? ' · <span style="color:var(--crit)">loja abaixo do mínimo</span>' : p.meta ? ' → ' + pctBr(p.pct) + ' = <span class="num">' + Rc0(p.comissao) + '</span>' : '') +
    (p.liberado && p.proxFaixa ? '<span class="muted"> · faltam ' + Rc0(p.proxFaixa.falta) + ' p/ ' + pctBr(p.proxFaixa.pct) + '</span>' : '') + '</div>').join('');
}
function eqRegras() {
  const F = MOTOR.equipe(S.ui.eqm || mesKey(S.hoje)); const RL = F.regras.lojas || {};
  const bloco = c => { const R = RL[c] || { minimo: 0, faixas: F.regras.faixas };
    return '<div class="card" style="margin-bottom:12px;box-shadow:none;border:1px solid var(--line)"><h3>' + EQ_NOME[c] + '</h3>' +
      '<div class="field"><label>Faturamento mínimo da loja no mês para liberar a comissão (R$)</label><input class="inp num" data-min="' + c + '" inputmode="decimal" value="' + (R.minimo ? valorInput(R.minimo / 100) : '') + '" placeholder="0 = sempre liberada"></div>' +
      '<label class="muted" style="font-size:12.5px">Faixas: a partir de X% da meta individual na loja → Y% de comissão sobre o que vendeu ali</label>' +
      '<div data-fx="' + c + '">' + R.faixas.map(f => eqFaixaLinha(f.de, f.pct)).join('') + '</div><button type="button" class="btn xs" data-a="eqFxAdd" data-loja="' + c + '">+ Faixa</button></div>'; };
  abrirModal('Regras de comissão por loja', '<form id="fRg">' + LOJAS_PDV.map(bloco).join('') + '<div class="err" id="rgErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri">Salvar regras</button></div></form>', {
    onMount: el => { $('#fRg', el).onsubmit = async e => { e.preventDefault();
      const lojas = {}; LOJAS_PDV.forEach(c => { lojas[c] = { minimo: $('[data-min="' + c + '"]', el).value, faixas: $$('[data-fx="' + c + '"] .eq-fx', el).map(r => ({ de: $('.fx-de', r).value, pct: $('.fx-pct', r).value })).filter(f => String(f.de).trim() !== '' || String(f.pct).trim() !== '') }; });
      const r = MOTOR.acao('saveFolhaRegras', [{ lojas }]); if (r.resultado && r.resultado.ok === false) return $('#rgErr').textContent = r.resultado.errors.join(' ');
      busy(true); try { await vdSalvarEquipe(r.alteradas); await vdCarregar(true); fecharModal(); render(); toast('Regras salvas.'); } catch (err) { $('#rgErr').textContent = err.message; } finally { busy(false); } }; }
  });
}
const eqFaixaLinha = (de, pct) => '<div class="eq-fx" style="display:flex;gap:8px;align-items:center;margin:6px 0"><span class="muted">a partir de</span><input class="inp num fx-de" style="width:80px" inputmode="decimal" value="' + (de ?? '') + '"><span class="muted">% da meta →</span><input class="inp num fx-pct" style="width:80px" inputmode="decimal" value="' + String(pct ?? '').replace('.', ',') + '"><span class="muted">%</span><button type="button" class="btn xs ghost" data-a="eqFxDel" aria-label="Remover faixa">×</button></div>';
const FICHA_ROT = [['nomeCompleto', 'Nome completo'], ['cpf', 'CPF'], ['nascimento', 'Nascimento', 'date'], ['rg', 'RG'], ['pis', 'PIS'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['endereco', 'Endereço'],
  ['pixTipo', 'Tipo da chave Pix'], ['pix', 'Chave Pix'], ['banco', 'Banco'], ['agencia', 'Agência'], ['conta', 'Conta'], ['emergNome', 'Contato de emergência'], ['emergTel', 'Telefone de emergência'], ['obs', 'Observações']];
function eqFicha(id) {
  const f = MOTOR.ficha(id); if (!f || f.ok === false) return toast((f && f.errors || ['Ficha não encontrada.']).join(' '), true);
  abrirModal('Ficha cadastral · ' + esc(f.nome), '<form id="fFi"><p class="muted" style="margin:0 0 12px;font-size:12.5px">' + esc(f.cargo || '') + (f.loja ? ' · ' + esc(EQ_NOME[f.loja] || f.loja) : '') + (f.atualizadoEm ? ' · atualizada em ' + new Date(f.atualizadoEm).toLocaleDateString('pt-BR') + (f.atualizadoPor ? ' por ' + esc(f.atualizadoPor) : '') : '') + '. Visível só para administradores.</p>' +
    '<div class="grid2">' + FICHA_ROT.map(([k, r, t]) => '<div class="field"' + (k === 'endereco' || k === 'obs' ? ' style="grid-column:1/-1"' : '') + '><label>' + r + '</label><input class="inp" data-fi="' + k + '" type="' + (t || 'text') + '" maxlength="' + (k === 'endereco' || k === 'obs' ? 200 : 80) + '" value="' + esc(f[k] || '') + '"></div>').join('') +
    '<div class="field"><label>Cargo</label><input class="inp" data-fi="cargo" maxlength="30" value="' + esc(f.cargo || '') + '"></div><div class="field"><label>Admissão</label><input class="inp" data-fi="admissao" type="date" value="' + esc(f.admissao || '') + '"></div></div>' +
    '<div class="err" id="fiErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Fechar</button><button class="btn pri">Salvar ficha</button></div></form>', {
    onMount: el => { $('#fFi', el).onsubmit = async e => { e.preventDefault(); const d = {}; $$('[data-fi]', el).forEach(i => { d[i.dataset.fi] = i.value.trim(); });
      const r = MOTOR.acao('saveFicha', [id, d]); if (r.resultado && r.resultado.ok === false) return $('#fiErr').textContent = r.resultado.errors.join(' ');
      busy(true); try { await vdSalvarEquipe(r.alteradas); await vdCarregar(true); fecharModal(); render(); toast('Ficha salva.'); } catch (err) { $('#fiErr').textContent = err.message; } finally { busy(false); } }; }
  });
}
function eqLancar(id) {
  const comp = S.ui.eqm || mesKey(S.hoje);
  const F = MOTOR.equipe(comp); const l = F.linhas.find(x => x.id === id); if (!l) return;
  const itens = [].concat((l.adiant || []).map(x => Object.assign({ t: 'Adiantamento' }, x)), (l.bonus || []).map(x => Object.assign({ t: 'Bônus' }, x)), (l.outros || []).map(x => Object.assign({ t: 'Desconto' }, x)));
  abrirModal('Lançamentos · ' + esc(l.nome) + ' · ' + mesTitulo(comp), '<form id="fEq"><div class="grid2"><div class="field"><label>Tipo</label><select class="inp" id="eqT"><option value="adiant">Adiantamento</option><option value="+">Bônus (+)</option><option value="-">Outro desconto (−)</option></select></div><div class="field"><label>Valor (R$)</label><input class="inp num" id="eqV" inputmode="decimal" required></div></div>' +
    '<div class="grid2"><div class="field"><label>Motivo</label><input class="inp" id="eqM" maxlength="80" required></div><div class="field"><label>Data</label><input class="inp" id="eqD" type="date" value="' + S.hoje + '"></div></div>' +
    '<div class="grid2"><div class="field"><label>Faltas (dias)</label><input class="inp num" id="eqF" value="' + (l.faltas || '') + '" inputmode="decimal"></div><div class="field"><label>DSR perdido (dias)</label><input class="inp num" id="eqDsr" value="' + (l.dsr || '') + '" inputmode="decimal"></div></div>' +
    (comp >= '2026-12' ? '<div class="grid2">' + LOJAS_PDV.map(c => { const p = (l.porLoja || []).find(x => x.loja === c); return '<div class="field"><label>Meta na ' + EQ_NOME[c] + ' (R$)</label><input class="inp num" data-meta="' + c + '" value="' + (p && p.meta ? valorInput(p.meta / 100) : '') + '" inputmode="decimal" placeholder="sem meta"></div>'; }).join('') + '</div>'
      : '<div class="field"><label>Meta do mês (R$)</label><input class="inp num" id="eqMe" value="' + (l.meta ? valorInput(l.meta / 100) : '') + '" inputmode="decimal"></div>') +
    (itens.length ? '<div class="aps">' + itens.map(x => '<div class="ap"><span>' + ddmmaa(x.data) + '</span><span>' + esc(x.t + ' · ' + x.motivo) + '</span><b class="num">' + Rc(x.valor) + '</b><button type="button" class="btn xs ghost" data-a="eqDel" data-id="' + esc(id) + '" data-item="' + esc(x.id) + '" aria-label="Remover">×</button></div>').join('') + '</div>' : '') +
    '<div class="err" id="eqErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Fechar</button><button type="button" class="btn" id="eqSalvarF">Salvar faltas e meta</button><button class="btn pri">Lançar</button></div></form>', {
    classe: 'sm', onMount: el => {
      $('#fEq', el).onsubmit = async e => { e.preventDefault(); if (await vdAcao('addFolhaItem', [comp, id, $('#eqT').value, { valor: $('#eqV').value, motivo: $('#eqM').value, data: $('#eqD').value }], 'Lançamento registrado.')) fecharModal(); };
      $('#eqSalvarF', el).onclick = async () => {
        if (comp >= '2026-12') {
          const metas = {}; $$('[data-meta]', el).forEach(i => { metas[i.dataset.meta] = i.value; });
          const r = MOTOR.acao('saveFolhaLanc', [comp, id, { faltas: $('#eqF').value || 0, dsr: $('#eqDsr').value || 0 }]);
          if (r.resultado && r.resultado.ok === false) return toast(r.resultado.errors.join(' '), true);
          busy(true); try { await vdSalvarEquipe(r.alteradas); } catch (e) { busy(false); return toast(e.message, true); } busy(false);
          if (await vdAcao('saveFolhaMetas', [comp, id, metas], 'Faltas e metas salvas.')) fecharModal();
        } else if (await vdAcao('saveFolhaLanc', [comp, id, { faltas: $('#eqF').value || 0, dsr: $('#eqDsr').value || 0, meta: $('#eqMe').value }], 'Faltas e meta salvas.')) fecharModal();
      };
    }
  });
}
Object.assign(ACTIONS, {
  vdMes: el => { const c = addMes(S.ui.vd || mesKey(S.hoje), +el.dataset.v); if (c > mesKey(S.hoje)) return; S.ui.vd = c; render(); },
  eqMes: el => { const c = addMes(S.ui.eqm || mesKey(S.hoje), +el.dataset.v); if (c > mesKey(S.hoje)) return; S.ui.eqm = c; render(); },
  vdRecarregar: async () => { VD.erro = null; await vdCarregar(true); render(); },
  vdAbrirRegistro: async el => { try { el.disabled = true; await DB.rpc('sync_abrir_registro'); await vdCarregar(true); render(); toast('Registro aberto por 15 minutos.'); } catch (e) { toast(e.message, true); el.disabled = false; } },
  eqLanc: el => eqLancar(el.dataset.id),
  eqFicha: el => eqFicha(el.dataset.id),
  eqRegras: () => eqRegras(),
  eqFxAdd: el => { $('[data-fx="' + el.dataset.loja + '"]').insertAdjacentHTML('beforeend', eqFaixaLinha('', '')); },
  eqFxDel: el => { el.closest('.eq-fx').remove(); },
  eqDel: async el => { if (await confirmar('Remover lançamento?', 'O valor deixa de contar no pagamento do mês.', 'Remover')) { fecharModal(); vdAcao('delFolhaItem', [S.ui.eqm || mesKey(S.hoje), el.dataset.id, el.dataset.item], 'Lançamento removido.'); } },
  eqFechar: async () => { const comp = S.ui.eqm || mesKey(S.hoje); if (await confirmar('Fechar ' + mesLabel(comp) + '?', 'Os valores ficam congelados: vendas que mudarem depois não alteram o que foi fechado. Revise antes de confirmar.', 'Fechar o mês', false)) vdAcao('fecharFolha', [comp], 'Mês fechado.'); },
  eqReabrir: async () => { const comp = S.ui.eqm || mesKey(S.hoje); if (await confirmar('Reabrir ' + mesLabel(comp) + '?', 'Os valores voltam a ser recalculados pelas vendas.', 'Reabrir')) vdAcao('reabrirFolha', [comp], 'Mês reaberto.'); },
  eqPago: el => {
    const comp = S.ui.eqm || mesKey(S.hoje); const F = MOTOR.equipe(comp); const l = F.linhas.find(x => x.id === el.dataset.id); if (!l) return;
    if (l.pago) { confirmar('Desfazer pagamento?', 'O pagamento de ' + esc(l.nome) + ' volta a ficar pendente.', 'Desfazer').then(ok => ok && vdAcao('marcarPago', [comp, l.id, { desfazer: true }], 'Pagamento desfeito.')); return; }
    abrirModal('Marcar como pago · ' + esc(l.nome), '<form id="fPg"><p style="margin:0 0 12px">Valor: <b>' + Rc(l.aPagar) + '</b></p><div class="grid2"><div class="field"><label>Data do pagamento</label><input class="inp" id="pgD" type="date" value="' + S.hoje + '" required></div><div class="field"><label>Forma</label><input class="inp" id="pgF" value="Pix" maxlength="30"></div></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn good">Confirmar pagamento</button></div></form>', {
      classe: 'sm', onMount: m => { $('#fPg', m).onsubmit = async e => { e.preventDefault(); if (await vdAcao('marcarPago', [comp, l.id, { data: $('#pgD').value, forma: $('#pgF').value }], 'Pagamento registrado.')) fecharModal(); }; }
    });
  }
});

/* ---------- conferência dos custos fixos (Wilma × contas recorrentes do BRV360) ---------- */
const CF_CHAVES = [['aluguel'], ['iptu'], ['pro-labore', 'pro labore', 'prolabore'], ['energia', 'luz'], ['agua'], ['internet', 'telefone'], ['contador', 'contabil'],
  ['sistema', 'assinatura'], ['marketing', 'filmaker', 'filmmaker'], ['limpeza', 'seguranca'], ['vendedor', 'salario', 'supervisor', 'folha'], ['prestacao', 'emprestimo', 'financiamento'], ['das', 'mei', 'imposto']];
const cfNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const cfGrupo = s => { const n = cfNorm(s); const i = CF_CHAVES.findIndex(g => g.some(k => n.includes(k))); return i < 0 ? 'outro:' + n : String(i); };
function cfConferencia(code) {
  const g = VD.params.grupo || {};
  const wil = (g.custos_wilma || []).filter(c => c.loja === code || c.loja === 'compartilhado');
  const espId = (S.espacos.find(e => e.slug === code) || {}).id;
  const brv = (S.A.rec || []).filter(r => r.espaco_id === espId && r.ativo && !r.excluido_em).map(r => {
    const t = (S.A.cad || []).find(c => c.id === r.tipo_id), cat = (S.A.cad || []).find(c => c.id === r.categoria_id);
    return { desc: r.descricao, valor: Math.round(+r.valor * 100), fixa: t && t.natureza === 'fixa', mercadoria: !!(cat && /mercadoria/i.test(cat.nome)) };
  });
  const grupos = {};
  wil.forEach(c => { const k = cfGrupo(c.item); (grupos[k] = grupos[k] || { w: [], b: [] }).w.push(c); });
  brv.forEach(r => { const k = cfGrupo(r.desc); (grupos[k] = grupos[k] || { w: [], b: [] }).b.push(r); });
  return Object.values(grupos).map(x => {
    const vw = soma(x.w, c => c.loja === 'compartilhado' ? c.valor / 2 : c.valor), soMerc = x.b.length && x.b.every(r => r.mercadoria), vb = soma(x.b.filter(r => soMerc || !r.mercadoria), r => r.valor);
    const st = !x.w.length ? (x.b.every(r => r.mercadoria) ? 'fora' : 'so_brv') : !x.b.length ? 'so_wilma' : Math.abs(vw - vb) < 100 ? 'igual' : 'diferente';
    return { wilma: x.w.map(c => c.item + (c.loja === 'compartilhado' ? ' (compartilhado, metade)' : '')).join(' + '), vw, brv: x.b.map(r => r.desc + (r.mercadoria ? ' (mercadoria: não é custo fixo)' : '')).join(' + '), vb, st };
  }).sort((a, b) => ['diferente', 'so_wilma', 'so_brv', 'igual', 'fora'].indexOf(a.st) - ['diferente', 'so_wilma', 'so_brv', 'igual', 'fora'].indexOf(b.st));
}
function vdConferenciaCard(code) {
  if (!eAdmin()) return '';
  const g = VD.params.grupo || {}; if (!(g.custos_wilma || []).length) return '';
  const L = cfConferencia(code); const nome = code === 'bravus' ? 'Bravus' : 'Bravinhos';
  const rot = { igual: ['p-paga', 'Igual'], diferente: ['p-hoje', 'Valor diferente'], so_wilma: ['p-atrasada', 'Só no Wilma'], so_brv: ['p-hoje', 'Só no BRV360'], fora: ['', 'Fora do cálculo'] };
  const tw = soma(L, x => x.vw), tb = soma(L.filter(x => x.st !== 'fora'), x => x.vb);
  const usando = (g.custos_fonte || 'wilma') === 'brv360';
  return '<div class="card c12"><h3>Conferência dos custos fixos · ' + nome + '<span class="r">Wilma ' + Rc0(tw) + ' × BRV360 ' + Rc0(tb) + '</span></h3>' +
    '<p class="muted" style="margin:0 0 10px;font-size:13px">O ponto de equilíbrio usa hoje a lista ' + (usando ? 'das <b>contas recorrentes fixas do BRV360</b>' : '<b>importada do Wilma</b>') + '. Para cumprir a decisão de manter os custos só no BRV360, acerte as diferenças em Contas e despesas (contas recorrentes) e depois troque a fonte abaixo. Custos rateados entre as lojas: escreva [rateio] nas observações da conta recorrente.</p>' +
    '<div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Wilma</th><th class="r">Valor</th><th>BRV360 (contas recorrentes)</th><th class="r">Valor</th><th>Situação</th></tr></thead><tbody>' +
    L.map(x => '<tr><td>' + esc(x.wilma || '—') + '</td><td class="r num">' + (x.wilma ? Rc0(x.vw) : '—') + '</td><td>' + esc(x.brv || '—') + '</td><td class="r num">' + (x.brv ? Rc0(x.vb) : '—') + '</td><td><span class="pill ' + rot[x.st][0] + '"><i></i>' + rot[x.st][1] + '</span></td></tr>').join('') +
    '</tbody></table></div><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm' + (usando ? '' : ' pri') + '" data-a="cfFonte" data-v="' + (usando ? 'wilma' : 'brv360') + '">' + (usando ? 'Voltar a usar a lista do Wilma' : 'Usar as contas recorrentes do BRV360') + '</button></div></div>';
}
ACTIONS.cfFonte = async el => {
  const v = el.dataset.v;
  const txt = v === 'brv360' ? 'O ponto de equilíbrio das duas lojas passa a usar as contas recorrentes fixas do BRV360 (sem as de mercadoria). Confira a tabela antes: itens que estão só no Wilma deixam de contar.' : 'O ponto de equilíbrio volta a usar a lista importada do Wilma.';
  if (!await confirmar('Trocar a fonte dos custos fixos?', txt, 'Trocar', false)) return;
  try {
    const g = Object.assign({}, VD.params.grupo || {}, { custos_fonte: v });
    const { error } = await S.sb.from('parametros').update({ dados: g }).eq('chave', 'grupo'); if (error) throw traduz(error);
    await vdCarregar(true); render(); toast('Fonte dos custos fixos atualizada.');
  } catch (e) { toast(e.message, true); }
};
