/* BRV360 • Motor de cálculo — GERADO por tools/montar_motor.py. Não edite à mão.
   Origem: painel Wilma v1.2.0 (código 313a7141446a). Regras de vendas, metas, projeção,
   ponto de equilíbrio e folha reaproveitadas sem reescrita; comissão por loja = tools/motor_brv360.js. */
const MOTOR = (function () {
  /* ---------- adaptadores dos serviços do Google ---------- */
  const OFF = -3 * 3600e3; // America/Fortaleza, sem horário de verão
  const p2 = n => String(n).padStart(2, '0');
  const Utilities = {
    formatDate(d, tz, p) {
      if (p === 'XXX') return '-03:00';
      const x = new Date((d instanceof Date ? d.getTime() : +new Date(d)) + OFF);
      return p.replace('yyyy', x.getUTCFullYear()).replace('MM', p2(x.getUTCMonth() + 1)).replace('dd', p2(x.getUTCDate()))
        .replace('HH', p2(x.getUTCHours())).replace('mm', p2(x.getUTCMinutes())).replace('ss', p2(x.getUTCSeconds()));
    },
    getUuid() { return (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2); },
    computeDigest() { throw new Error('indisponível no BRV360'); }
  };
  let PROPS = {};
  const PropertiesService = { getScriptProperties: () => ({
    getProperty: k => (k in PROPS ? PROPS[k] : null), setProperty: (k, v) => { PROPS[k] = String(v); SUJOS[k] = 1; }, deleteProperty: k => { delete PROPS[k]; SUJOS[k] = 1; } }) };
  let SUJOS = {};
  const CacheService = { getScriptCache: () => ({ get: () => null, getAll: () => ({}), put() {}, putAll() {}, remove() {}, removeAll() {} }) };
  const LockService = { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) };
  const Session = { getActiveUser: () => ({ getEmail: () => '' }) };
  // Planilhas: o espelho pdv_linhas (objetos {coluna: valor}) volta como linhas de valores
  let DADOS = {}; // { idPlanilha: { aba: [ {coluna: valor} ] } }
  const DATA_COL = /^(Data|Prazo|Validade|Última)|Data\/Hora| Em$/;
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)$/;
  const Sheets = { Spreadsheets: {
    get(id) { const d = DADOS[id]; if (!d) throw new Error('Sem dados sincronizados desta loja.');
      return { properties: { title: id, timeZone: 'America/Fortaleza' }, sheets: Object.keys(d).map(t => ({ properties: { title: t } })) }; },
    Values: { batchGet(id, opt) {
      const d = DADOS[id] || {};
      return { valueRanges: opt.ranges.map(r => {
        const aba = r.replace(/^'|'$/g, '').replace(/''/g, "'"); const rows = d[aba] || [];
        const head = []; const seen = {};
        rows.forEach(o => Object.keys(o).forEach(k => { if (!seen[k]) { seen[k] = 1; head.push(k); } }));
        ((REQUIRED && REQUIRED[aba]) || []).forEach(k => { if (!seen[k]) { seen[k] = 1; head.push(k); } });
        const dcol = head.map(h => DATA_COL.test(h));
        const values = [head].concat(rows.map(o => head.map((h, j) => {
          let v = o[h]; if (v === undefined || v === null) return '';
          if (dcol[j] && typeof v === 'string' && ISO.test(v)) v = (Date.parse(v) + OFF) / 864e5 + 25569; // vira data como no Wilma
          return v;
        })));
        return { values };
      }) };
    } }
  } };
  // login do Wilma não se aplica: o acesso já foi conferido pelo BRV360 (RLS no banco)
  function guard_() { return { perfil: 'ADMIN', nome: NOME_USUARIO }; }
  let NOME_USUARIO = 'BRV360';
  function withLock_(fn) { return fn(); }   // o banco do BRV360 controla a concorrência
  function hist_() {}                       // o histórico fica na auditoria do BRV360
  /* ---------- código do Wilma ---------- */
/**
 * ============================================================================
 *  WILMA — Painel de gestão do grupo (Bravus + Bravinhos)
 *  Plataforma: Google Apps Script (App da Web, entrada com usuário e chave)
 *  Versão 1.0.0
 *  Versão 1.1.0 — Pagamento da equipe: fechamento do mês com comissão por % de atingimento
 *    da meta individual (vendas nas duas lojas), adiantamentos, INSS/IRRF e total a pagar.
 *  Versão 1.2.0 — Fichas cadastrais dos colaboradores (dados pessoais, Pix, admissão).
 *
 *  - LÊ as planilhas dos sistemas das lojas pela API do Google Planilhas. Não grava
 *    nada nelas: o projeto pede apenas permissão de LEITURA (spreadsheets.readonly).
 *  - As configurações da Wilma (lojas, custos fixos, parâmetros e limites dos
 *    alertas) ficam nas Propriedades do próprio script.
 *  - Os cálculos de vendas, estoque e comissões usam o mesmo núcleo dos sistemas
 *    das lojas (core.gs), para os números baterem com os painéis de cada loja.
 * ============================================================================
 */
const APP = 'Wilma';
const VERSAO = '1.2.0';
const TZ = 'America/Fortaleza';
const S = {
  PROD: 'Produtos', MOV: 'Movimentos', VEN: 'Vendas', ITE: 'ItensVenda', PAG: 'Pagamentos', DEV: 'Devolucoes',
  USU: 'Usuarios', CFG: 'Config', CLI: 'Clientes', CND: 'Condicionais', CIT: 'CondicionalItens',
  CRG: 'ComissaoRegras', CCP: 'ComissaoCompetencias', CAP: 'ComissaoApuracao', CAJ: 'ComissaoAjustes', CPG: 'ComissaoPagamentos', CVC: 'VendedorCorrecoes',
  FUN: 'Funcionarios'
};
/** Abas obrigatórias para reconhecer a planilha como um sistema PDV (e colunas mínimas). */
const REQUIRED = {
  Vendas: ['Nº Venda', 'Data/Hora', 'Status', 'Total (R$)', 'Subtotal (R$)', 'CMV (R$)'],
  ItensVenda: ['Nº Venda', 'ID/SKU', 'Qtd', 'Total Líquido (R$)'],
  Produtos: ['ID/SKU', 'Produto', 'Estoque Inicial'],
  Movimentos: ['ID/SKU', 'Quantidade'],
  Pagamentos: ['Nº Venda', 'Forma', 'Valor (R$)'],
  Devolucoes: ['ID Devolução', 'Nº Venda Origem', 'Valor Total (R$)'],
  Config: ['Chave', 'Valor']
};
const LOJAS_PADRAO = [
  { code: 'bravus', nome: 'Bravus', cor: '#1C1C1E', id: '' },
  { code: 'bravinhos', nome: 'Bravinhos', cor: '#C18044', id: '' }
];
/** Parâmetros por loja (todos em branco até o proprietário informar: nada é inventado). */
const PARAMS_LOJA = [
  ['REGIME', 'Regime tributário (texto livre, ex.: Simples Nacional)', 'texto'],
  ['IMPOSTO_PCT', 'Alíquota efetiva de imposto sobre as vendas (%)', 'pct'],
  ['TAXA_DEBITO_PCT', 'Taxa da maquininha — débito (%)', 'pct'],
  ['TAXA_CREDITO_PCT', 'Taxa da maquininha — crédito à vista (%)', 'pct'],
  ['TAXA_PARCELADO_PCT', 'Taxa da maquininha — crédito parcelado (%)', 'pct'],
  ['TAXA_PIX_PCT', 'Taxa do Pix (%)', 'pct'],
  ['TAXA_LINK_PCT', 'Taxa do link de pagamento (%) — em branco usa a do crédito', 'pct'],
  ['TAXA_ANTECIPACAO_PCT', 'Taxa de antecipação de recebíveis do cartão de crédito (%) — em branco = não antecipa', 'pct'],
  ['CUSTO_VENDA_RS', 'Custo por venda (sacola, embalagem, brinde) em R$', 'rs'],
  ['CUSTO_VENDA_PCT', 'Custo por venda em % do valor (use este OU o valor em R$)', 'pct'],
  ['COMISSAO_MODO', 'Comissão no cálculo: SISTEMA (usa o módulo de comissões da loja) ou PERCENTUAL', 'opcao:SISTEMA,PERCENTUAL'],
  ['COMISSAO_PCT', 'Comissão fixa (%) — usada quando o modo é PERCENTUAL', 'pct'],
  ['META_LUCRO_RS', 'Meta de lucro mensal em R$ — opcional', 'rs'],
  ['META_LUCRO_PCT', 'Meta de lucro em % das vendas — opcional (use este OU o valor em R$)', 'pct']
];
/** Parâmetros do grupo: rateio de custos compartilhados e limites dos alertas. */
const PARAMS_GRUPO = [
  ['RATEIO', 'Divisão dos custos compartilhados: METADE, FATURAMENTO (proporcional às vendas do mês) ou PERCENTUAL', 'opcao:METADE,FATURAMENTO,PERCENTUAL', 'METADE'],
  ['RATEIO_PCT_BRAVUS', 'Quando o rateio é PERCENTUAL: % dos custos compartilhados que fica com o Bravus (o resto vai para o Bravinhos)', 'pct', ''],
  ['MARGEM_JANELA_DIAS', 'Dias usados para calcular a margem de contribuição (média recente, mais estável que só o mês)', 'int', 90],
  ['RECEBER_ALERTA_DIAS', 'Alerta de "a receber" em aberto há mais de N dias', 'int', 15],
  ['ESTOQUE_PARADO_DIAS', 'Peça sem venda há mais de N dias = estoque parado', 'int', 90],
  ['COBERTURA_MIN_DIAS', 'Alerta se o estoque cobrir menos que N dias de venda', 'int', 30],
  ['COBERTURA_MAX_DIAS', 'Alerta de excesso se o estoque cobrir mais que N dias de venda', 'int', 180],
  ['RUPTURA_TOP', 'Quantos produtos mais vendidos (últimos 30 dias) acompanhar para ruptura', 'int', 20],
  ['DESCONTO_ALERTA_PCT', 'Alerta se o desconto médio dos últimos 7 dias passar de N%', 'pct', 10],
  ['TROCAS_ALERTA_PCT', 'Alerta se trocas e devoluções do mês passarem de N% das vendas', 'pct', 8],
  ['VARIACAO_ALERTA_PCT', 'Variação (%) de ticket médio e peças por venda que gera aviso', 'pct', 10]
];

/* ============================================================================
 *  APP DA WEB
 * ========================================================================== */
let __me = null;
/** Confere a sessão. soAdmin = só o administrador. */
/** Tela de entrada (público): nomes para escolher e se é o primeiro acesso. */
/** Primeiro acesso: o proprietário (conectado à própria conta Google) cria a chave de administrador. */
/** Inclui ou altera um usuário (só administrador). Chave em branco = mantém a atual. */
/* ============================================================================
 *  LEITURA DAS PLANILHAS DAS LOJAS (somente leitura)
 * ========================================================================== */
let __ss = null, __cfg = null, __uname = null, __movCols = null, __tc = {}, __store = null;
/* A leitura usa a API do Google Planilhas (serviço avançado "Sheets") porque ela aceita a permissão
   SOMENTE LEITURA; o SpreadsheetApp.openById exigiria permissão de edição. */
const DATE_COL = /^(Data|Prazo|Validade|Última)|Data\/Hora| Em$/;
function ss_() { if (!__ss) throw new Error('Nenhuma loja selecionada.'); return __ss; }
/** Seleciona a loja cuja planilha será lida (zera os caches da leitura anterior). */
function useStore_(L) {
  if (!L || !L.id) throw new Error('A planilha da loja ' + (L ? L.nome : '') + ' ainda não foi ligada à Wilma (Configurações › Lojas).');
  if (__store && __store.code === L.code && __ss) return;
  let meta;
  try { meta = Sheets.Spreadsheets.get(L.id, { fields: 'properties(title,timeZone),sheets(properties(title))' }); }
  catch (e) { throw new Error('Não consegui abrir a planilha da loja ' + L.nome + '. Confira o link em Configurações › Lojas. (' + e.message + ')'); }
  const names = (meta.sheets || []).map(function (x) { return x.properties.title; });
  __ss = { id: L.id, title: meta.properties.title, tz: meta.properties.timeZone || TZ, names: names, vals: null };
  __store = L; __cfg = null; __uname = null; __movCols = null; __tc = {};
}
/** Lê de uma vez (um único pedido) todas as abas que a Wilma usa. */
function loadValues_() {
  const ss = ss_(); if (ss.vals) return ss.vals;
  const want = Object.keys(S).map(function (k) { return S[k]; }).filter(function (n) { return ss.names.indexOf(n) >= 0; });
  const res = want.length ? Sheets.Spreadsheets.Values.batchGet(ss.id, { ranges: want.map(function (n) { return "'" + n.replace(/'/g, "''") + "'"; }), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' }) : { valueRanges: [] };
  const off = tzOffsetMs_(ss.tz); ss.vals = {};
  (res.valueRanges || []).forEach(function (vr, i) {
    const rows = vr.values || [];
    const head = (rows[0] || []).map(function (h) { return str_(h); });
    const dcols = []; head.forEach(function (h, j) { if (DATE_COL.test(h)) dcols.push(j); });
    for (let r = 1; r < rows.length; r++) dcols.forEach(function (j) { const v = rows[r][j]; if (typeof v === 'number' && v > 0) rows[r][j] = new Date(Math.round((v - 25569) * 864e5) - off); });
    ss.vals[want[i]] = rows;
  });
  return ss.vals;
}
/** Fuso da planilha em ms (ex.: Fortaleza = −3h). */
function tzOffsetMs_(tz) { const o = Utilities.formatDate(new Date(), tz || TZ, 'XXX'); if (o === 'Z') return 0; const m = o.match(/([+-])(\d\d):?(\d\d)/); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 6e4 : 0; }
/** Aba por NOME de coluna. Tolerante: coluna que não existe nesta loja volta vazia; aba opcional ausente = tabela vazia. */
function T_(name) {
  const key = (__store ? __store.code : '') + '|' + name;
  if (__tc[key]) return __tc[key];
  const all = loadValues_(); const values = all[name];
  const sh = !!values;
  let head = [], rows = [];
  if (sh) {
    head = (values[0] || []).map(function (h) { return str_(h); }); rows = values.slice(1);
  } else if (REQUIRED[name]) {
    throw new Error('A planilha da loja ' + (__store ? __store.nome : '') + ' não tem a aba "' + name + '". Confira se o link é da planilha do sistema PDV.');
  }
  const idx = {}; head.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });
  (REQUIRED[name] || []).forEach(function (h) { if (!(h in idx)) throw new Error('Coluna "' + h + '" não encontrada na aba ' + name + ' da loja ' + (__store ? __store.nome : '') + '.'); });
  const t = { name: name, head: head, idx: idx, rows: rows, exists: !!sh,
    g: function (r, h) { return h in idx ? r[idx[h]] : ''; },
    obj: function (r) { const o = {}; head.forEach(function (h, i) { if (h) o[h] = r[i]; }); return o; } };
  __tc[key] = t;
  return t;
}
function cfg_() {
  if (__cfg) return Object.assign({}, __cfg);
  const t = T_(S.CFG); const o = {};
  t.rows.forEach(function (r) { const k = str_(t.g(r, 'Chave')); if (k) o[k] = t.g(r, 'Valor'); });
  if (!('ESTOQUE_MINIMO_PADRAO' in o)) o.ESTOQUE_MINIMO_PADRAO = 0;
  __cfg = o; return Object.assign({}, o);
}
/** Usuários da loja (sem PIN/hash: a Wilma não precisa deles). */
function users_() {
  const t = T_(S.USU);
  return t.rows.map(function (r, i) {
    const perfil = perfil_(t.g(r, 'Perfil')); const com = str_(t.g(r, 'Comissionável'));
    return { i: i, user: str_(t.g(r, 'Usuário')).toLowerCase(), nome: str_(t.g(r, 'Nome')), perfil: perfil, ativo: yes_(t.g(r, 'Ativo')),
      meta: c_(t.g(r, 'Meta Mensal (R$)')), equipe: str_(t.g(r, 'Equipe')), comissionavel: com ? yes_(com) : perfil !== 'ADMIN' };
  }).filter(function (u) { return u.user; });
}

/* ============================================================================
 *  CONFIGURAÇÃO DA WILMA (Propriedades do script)
 * ========================================================================== */
function props_() { return PropertiesService.getScriptProperties(); }
function pget_(k, def) { const v = props_().getProperty(k); if (!v) return def; try { return JSON.parse(v); } catch (e) { return def; } }
function pput_(k, v) { const s = JSON.stringify(v); if (s.length > 8800) throw new Error('Configuração grande demais para salvar (' + k + ').'); props_().setProperty(k, s); }
function lojas_() {
  const saved = pget_('WILMA_LOJAS', null) || [];
  return LOJAS_PADRAO.map(function (d) { const s = saved.find(function (x) { return x.code === d.code; }) || {}; return { code: d.code, nome: s.nome || d.nome, cor: s.cor || d.cor, id: s.id || '' }; });
}
function loja_(code) { const L = lojas_().find(function (x) { return x.code === code; }); if (!L) throw new Error('Loja desconhecida: ' + code); return L; }
function custos_() { return (pget_('WILMA_CUSTOS', []) || []).map(function (c) { return { id: c.id, loja: c.loja, item: c.item, valor: Math.round(Number(c.valor) || 0), ini: c.ini || '', fim: c.fim || '', obs: c.obs || '', em: c.em || 0 }; }); }
function params_() {
  const p = pget_('WILMA_PARAMS', {}) || {};
  const out = { grupo: {} };
  LOJAS_PADRAO.forEach(function (L) { out[L.code] = {}; PARAMS_LOJA.forEach(function (d) { const v = p[L.code] && p[L.code][d[0]]; out[L.code][d[0]] = v === undefined || v === null ? '' : v; }); });
  PARAMS_GRUPO.forEach(function (d) { const v = p.grupo && p.grupo[d[0]]; out.grupo[d[0]] = v === undefined || v === null || v === '' ? d[3] : v; });
  return out;
}
/* ============================================================================
 *  CONSULTAS PÚBLICAS (chamadas pela tela)
 * ========================================================================== */
/** Painel completo de uma loja na competência (aaaa-MM). force = ignora o cache de 5 minutos. */
/* ============================================================================
 *  PAINEL DA LOJA
 * ========================================================================== */
function monthRange_(comp) {
  const s = dayStart_(comp + '-01').getTime(); const e = dayStart_(compNext_(comp) + '-01').getTime();
  return { s: s, e: e, dias: Math.round((e - s) / 864e5) };
}
function sum_(a, f) { return a.reduce(function (z, x) { return z + f(x); }, 0); }
function pct_(a, b) { return b ? a / b : 0; }
function money_(cents) { const neg = cents < 0; const v = Math.abs(Math.round(cents)) / 100; return (neg ? '-' : '') + 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function money0_(cents) { const neg = cents < 0; const v = Math.round(Math.abs(cents) / 100); return (neg ? '-' : '') + 'R$ ' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function pctTxt_(x, d) { return (x * 100).toFixed(d === undefined ? 1 : d).replace('.', ',') + '%'; }
function dm_(ms) { return fmt_(new Date(ms), 'dd/MM'); }

/**
 * Vendas importadas de outro sistema (chave "IMP|" no sistema da loja): itens sem custo no cadastro
 * ficam com o custo em branco. Marca essas vendas/itens para que a margem use só a parte com custo
 * conhecido (o CMV dessa parte é estendido proporcionalmente ao total), em vez de tratar o custo como zero.
 */
function impAdjust_(D) {
  if (D.__imp) return D;
  const tV = T_(S.VEN), tI = T_(S.ITE); const imp = {}, fila = {};
  tV.rows.forEach(function (r) { if (str_(tV.g(r, 'Chave Requisição')).indexOf('IMP|') === 0) imp[str_(tV.g(r, 'Nº Venda'))] = 1; });
  tI.rows.forEach(function (r) { const no = str_(tI.g(r, 'Nº Venda')); if (!imp[no]) return; (fila[no] = fila[no] || []).push(isBlank_(tI.g(r, 'Custo Total (R$)'))); });
  const by = {}; D.sales.forEach(function (x) { x.imp = !!imp[x.no]; x.semCusto = 0; by[x.no] = x; });
  D.items.forEach(function (x) { const q = fila[x.no]; if (!q || !q.length) return; if (q.shift()) { x.semCusto = true; if (by[x.no]) by[x.no].semCusto += x.liq; } });
  D.__imp = true; return D;
}
function semCustoOf_(k) { return sum_(k._sales || [], function (x) { return x.semCusto || 0; }); }
/** CMV ajustado: com parte da receita sem custo conhecido, aplica a proporção de custo da parte conhecida ao total. */
function cmvAdj_(k) { const sem = semCustoOf_(k); const base = k.receita - sem; return sem > 0 && base > 0 ? Math.round(k.cmv * k.receita / base) : k.cmv; }

/** Faturamento de um dia (mesma regra das lojas, v2.7): vendas − parte a receber (fiado) + fiado recebido no dia − devoluções. */
function dayRev_(D, cur, t) {
  const f = function (ms) { return ms >= t && ms < t + 864e5; };
  return sum_(cur._sales.filter(function (x) { return f(x.t); }), function (x) { return x.total - (x.fiado || 0); }) +
    sum_(D.pays.filter(function (p) { return p.obs === 'Quitação de pendência' && f(p.recEm) && cur._concl && cur._concl[p.no]; }), function (p) { return p.valor; }) -
    sum_(cur._devs.filter(function (d) { return f(d.t); }), function (d) { return d.valor; });
}

function storePanel_(L, comp, now) {
  useStore_(L);
  const P = params_(); const G = P.grupo; const PL = P[L.code];
  const M = monthRange_(comp); const parcial = now < M.e && now >= M.s;
  const fimEfetivo = parcial ? Math.min(M.e, dayStart_(fmt_(new Date(now), 'yyyy-MM-dd')).getTime() + 864e5) : M.e;
  const decorridos = parcial ? Math.round((fimEfetivo - M.s) / 864e5) : M.dias;
  const D = impAdjust_(data_()); const cfg = cfg_();
  const saleT = {}; D.sales.forEach(function (x) { saleT[x.no] = x; });

  // ---- vendas do mês (até hoje) e comparação com o mesmo trecho do mês anterior
  const cur = kpis_(D, M.s, fimEfetivo);
  const Mp = monthRange_(compPrev_(comp));
  const prevEnd = parcial ? Math.min(Mp.e, Mp.s + decorridos * 864e5) : Mp.e;
  const prev = kpis_(D, Mp.s, prevEnd);
  const pub = function (k) {
    k = Object.assign({}, k, { cmv: cmvAdj_(k) });
    return { faturamento: k.receita, bruto: k.bruto, desconto: k.desconto, descPct: k.descPct, devolucoes: k.devolucoes, vendas: k.vendas, pecas: k.pecas,
      ticket: k.ticket, pa: k.vendas ? k.pecas / k.vendas : 0, precoMedio: k.precoMedio, cmv: k.cmv, lucroBruto: k.receita - k.cmv,
      margemBruta: pct_(k.receita - k.cmv, k.receita), cashback: k.cashbackResgatado, canceladas: k.canceladas, pendente: k.pendente,
      trocasPct: pct_(k.devolucoes, k.liquido) };
  };
  const today0 = dayStart_(fmt_(new Date(now), 'yyyy-MM-dd')).getTime();
  const hoje = parcial ? kpis_(D, today0, today0 + 864e5) : null;
  const ult7 = parcial ? kpis_(D, today0 - 6 * 864e5, today0 + 864e5) : null;
  const prev30 = kpis_(D, today0 - 37 * 864e5, today0 - 6 * 864e5);

  // ---- série diária do mês (faturamento líquido de devoluções por dia)
  const serie = [];
  for (let t = M.s; t < M.e; t += 864e5) {
    if (t >= fimEfetivo) { serie.push(null); continue; }
    const v = dayRev_(D, cur, t);
    serie.push(v);
  }

  // ---- categorias, formas, canais e equipe
  const items = D.items.filter(function (x) { return cur._nos[x.no]; });
  const byCat = {};
  items.forEach(function (x) { const k = x.cat || 'Sem categoria'; const o = byCat[k] = byCat[k] || { cat: k, qtd: 0, receita: 0, custo: 0, sem: 0 }; o.qtd += x.qtd; o.receita += x.liq; o.custo += x.custo; if (x.semCusto) o.sem += x.liq; });
  Object.keys(byCat).forEach(function (k) { const o = byCat[k]; const b = o.receita - o.sem; if (o.sem > 0) o.custo = b > 0 ? Math.round(o.custo * o.receita / b) : o.custo; });
  const skuCat = {}; D.items.forEach(function (x) { skuCat[x.sku] = x.cat || 'Sem categoria'; });
  cur._devs.forEach(function (d) { const k = skuCat[d.sku] || 'Sem categoria'; const o = byCat[k] = byCat[k] || { cat: k, qtd: 0, receita: 0, custo: 0 }; o.qtd -= d.qtd; o.receita -= d.valor; o.custo -= d.custo; });
  // v2.9: "a receber anterior ao sistema" recebido no período entra como uma linha própria (custo estimado pelo CMV médio, como no sistema da loja)
  const legBy = {}; D.sales.forEach(function (x) { if (x.leg && x.status === 'Concluída') legBy[x.no] = x; });
  const legRec = D.pays.filter(function (p) { return legBy[p.no] && p.obs === 'Quitação de pendência' && p.recEm >= M.s && p.recEm < fimEfetivo; });
  if (legRec.length) {
    const tt = sum_(cur._sales, function (x) { return x.total; }), cm = tt > 0 ? sum_(cur._sales, function (x) { return x.cmv; }) / tt : 0;
    const o = byCat['A receber anterior (recebido)'] = { cat: 'A receber anterior (recebido)', qtd: 0, receita: 0, custo: 0, sem: 0 };
    legRec.forEach(function (p) { o.receita += p.valor; o.custo += Math.round(p.valor * cm); });
  }
  const catTot = sum_(Object.keys(byCat), function (k) { return byCat[k].receita; });
  const categorias = Object.keys(byCat).map(function (k) { const o = byCat[k]; return { cat: o.cat, qtd: o.qtd, receita: o.receita, lucro: o.receita - o.custo, margem: pct_(o.receita - o.custo, o.receita), share: pct_(o.receita, catTot) }; })
    .sort(function (a, b) { return b.receita - a.receita; });
  const byForma = {};
  D.pays.filter(function (p) { return cur._nos[p.no]; }).forEach(function (p) { byForma[p.forma || '—'] = (byForma[p.forma || '—'] || 0) + p.valor; });
  const formas = Object.keys(byForma).map(function (k) { return { forma: k, valor: byForma[k] }; }).sort(function (a, b) { return b.valor - a.valor; });
  const byCanal = {};
  cur._sales.forEach(function (x) { const o = byCanal[x.canal] = byCanal[x.canal] || { canal: x.canal, vendas: 0, total: 0 }; o.vendas++; o.total += x.total; });
  const canTot = sum_(cur._sales, function (x) { return x.total; });
  const canais = Object.keys(byCanal).map(function (k) { const o = byCanal[k]; return { canal: o.canal, vendas: o.vendas, total: o.total, share: pct_(o.total, canTot) }; }).sort(function (a, b) { return b.total - a.total; });

  // ---- comissões (mesmo cálculo do sistema da loja)
  const com = commissions_(comp, M, now);
  const team = {};
  cur._sales.forEach(function (x) { const k = x.vendId && x.vendId.charAt(0) === '#' ? '#' + x.vend : (x.vendId || ('~' + x.vend)); /* importadas sem comissão: uma linha por nome */ const o = team[k] = team[k] || { id: x.vendId, nome: x.vendId ? x.vend : (x.vend || 'Sem vendedor'), vendas: 0, total: 0, pecas: 0, desconto: 0, bruto: 0 }; o.vendas++; o.total += x.total; o.pecas += x.pecas; o.desconto += x.desc; o.bruto += x.sub; });
  legRec.forEach(function (p) { const x = legBy[p.no]; const k = x.vendId && x.vendId.charAt(0) === '#' ? '#' + x.vend : (x.vendId || ('~' + x.vend)); const o = team[k] = team[k] || { id: x.vendId, nome: x.vendId ? x.vend : (x.vend || 'Sem vendedor'), vendas: 0, total: 0, pecas: 0, desconto: 0, bruto: 0 }; o.total += p.valor; });
  const equipe = Object.keys(team).map(function (k) { const o = team[k]; const c = o.id && com.porVendedor[o.id] ? com.porVendedor[o.id] : null;
    return { nome: o.nome, semVendedor: !o.id, vendas: o.vendas, total: o.total, ticket: o.vendas ? Math.round(o.total / o.vendas) : 0, pa: o.vendas ? o.pecas / o.vendas : 0, descPct: pct_(o.desconto, o.bruto), comissao: c ? c.final : 0, faixa: c ? c.faixaTxt : '' }; })
    .sort(function (a, b) { return b.total - a.total; });

  // ---- estoque
  const prods = products_(); const st = stockMap_(prods, D.tMov);
  const lastSale = {}; const sold30 = {}; const d30 = today0 - 29 * 864e5;
  D.items.forEach(function (x) {
    const s = saleT[x.no]; if (!s || s.status !== 'Concluída') return;
    if (!lastSale[x.sku] || s.t > lastSale[x.sku]) lastSale[x.sku] = s.t;
    if (s.t >= d30 && s.t < today0 + 864e5) sold30[x.sku] = (sold30[x.sku] || 0) + x.qtd;
  });
  D.devs.forEach(function (d) { if (d.t >= d30 && sold30[d.sku]) sold30[d.sku] -= d.qtd; });
  const paradoDias = Math.max(1, num_(G.ESTOQUE_PARADO_DIAS) || 90); const limParado = today0 - paradoDias * 864e5;
  let valCusto = 0, valVenda = 0, pecasEst = 0, zerados = 0, baixos = 0;
  const parado = { pecas: 0, valorCusto: 0, valorVenda: 0, porCat: {}, lista: [] };
  prods.forEach(function (p) {
    if (!p.ativo) return; const q = st[p.sku];
    if (q <= 0) zerados++; else if (q <= minStock_(p, cfg)) baixos++;
    if (q <= 0) return;
    valCusto += q * p.custoTotal; valVenda += q * p.efetivo; pecasEst += q;
    const ref = lastSale[p.sku] || p.cadastro || 0;
    if (ref && ref < limParado) {
      parado.pecas += q; parado.valorCusto += q * p.custoTotal; parado.valorVenda += q * p.efetivo;
      const k = p.cat || 'Sem categoria'; parado.porCat[k] = (parado.porCat[k] || 0) + q * p.custoTotal;
      parado.lista.push({ nome: p.nome, tam: p.tam, cat: k, estoque: q, valorCusto: q * p.custoTotal, dias: Math.floor((today0 - ref) / 864e5), nuncaVendeu: !lastSale[p.sku] });
    }
  });
  parado.lista.sort(function (a, b) { return b.valorCusto - a.valorCusto; }); parado.lista = parado.lista.slice(0, 15);
  parado.porCat = Object.keys(parado.porCat).map(function (k) { return { cat: k, valorCusto: parado.porCat[k] }; }).sort(function (a, b) { return b.valorCusto - a.valorCusto; });
  const vend30 = sum_(Object.keys(sold30), function (k) { return Math.max(0, sold30[k]); });
  const cobertura = vend30 > 0 ? Math.round(pecasEst / (vend30 / 30)) : null;
  const topN = Math.max(1, num_(G.RUPTURA_TOP) || 20);
  const pById = {}; prods.forEach(function (p) { pById[p.sku] = p; });
  const top = Object.keys(sold30).filter(function (k) { return sold30[k] > 0 && pById[k] && pById[k].ativo; }).sort(function (a, b) { return sold30[b] - sold30[a]; }).slice(0, topN);
  const ruptura = top.filter(function (k) { const p = pById[k]; const mn = minStock_(p, cfg); return st[k] <= 0 || st[k] <= Math.max(mn, 0) || st[k] <= 1; })
    .map(function (k) { const p = pById[k]; return { nome: p.nome, tam: p.tam, cor: p.cor, estoque: st[k], vendidos30: sold30[k] }; });

  // ---- clientes
  const d90 = today0 - 89 * 864e5; const ativos = {}; const firstBuy = {};
  D.sales.forEach(function (x) { if (x.status !== 'Concluída' || !x.cliente_id) return; if (x.t >= d90) ativos[x.cliente_id] = 1; if (!firstBuy[x.cliente_id] || x.t < firstBuy[x.cliente_id]) firstBuy[x.cliente_id] = x.t; });
  const cliMes = {}; cur._sales.forEach(function (x) { if (x.cliente_id) cliMes[x.cliente_id] = 1; });
  const cm = Object.keys(cliMes); const recorr = cm.filter(function (k) { return firstBuy[k] < M.s; }).length;
  const identificadas = cur._sales.filter(function (x) { return x.cliente_id; }).length;
  const clientes = { ativos90: Object.keys(ativos).length, compraramMes: cm.length, recorrentes: recorr, novos: cm.length - recorr, recompraPct: pct_(recorr, cm.length), identificadasPct: pct_(identificadas, cur._sales.length) };

  // ---- a receber (fiado) — situação de HOJE, todas as vendas
  const rDias = Math.max(1, num_(G.RECEBER_ALERTA_DIAS) || 15); const limRec = now - rDias * 864e5;
  const pend = D.sales.filter(function (x) { return x.status === 'Concluída' && x.pend > 0; });
  const venc = pend.filter(function (x) { return x.t < limRec; });
  const receber = { total: sum_(pend, function (x) { return x.pend; }), qtd: pend.length, vencido: sum_(venc, function (x) { return x.pend; }), vencidoQtd: venc.length,
    clientesVencidos: Object.keys(venc.reduce(function (o, x) { o[x.cliente_id || x.cliente || x.no] = 1; return o; }, {})).length, dias: rDias,
    maisAntigos: venc.sort(function (a, b) { return a.t - b.t; }).slice(0, 8).map(function (x) { return { no: x.no, cliente: x.cliente || '—', valor: x.pend, dias: Math.floor((now - x.t) / 864e5) }; }) };

  // ---- condicionais
  const condicionais = condicionais_(now);

  // v2.9: metas e projeção do mês com os pesos dos dias e os feriados (mesma regra dos sistemas das lojas)
  let metas = null; try { metas = goals_(D, cfg, users_(), comp, now); } catch (e) { console.error('metas: ' + e); }
  const projW = metas && metas.projecao && parcial ? { valor: Math.round(metas.projecao.valor * 100), dias: metas.projecao.diasRestantes } : null;
  // ---- ponto de equilíbrio
  const pe = breakEven_(L, comp, M, parcial, decorridos, now, D, cur, com, P, projW);

  const out = {
    loja: { code: L.code, nome: L.nome, cor: L.cor, nomeSistema: str_(cfg.NOME_LOJA) || L.nome }, comp: comp, label: compLabel_(comp), parcial: parcial,
    dias: { decorridos: decorridos, total: M.dias, restantes: parcial ? M.dias - decorridos : 0 }, geradoEm: fmt_(new Date(now), 'dd/MM HH:mm'),
    kpis: pub(cur), anterior: pub(prev), anteriorLabel: compLabel_(compPrev_(comp)) + (parcial ? ' (mesmos ' + decorridos + ' dias)' : ''),
    hoje: hoje ? { faturamento: hoje.receita, vendas: hoje.vendas, devolucoes: hoje.devolucoes } : null, ult7: ult7 ? { faturamento: ult7.receita, vendas: ult7.vendas, descPct: ult7.descPct } : null,
    serie: serie, categorias: categorias, formas: formas, canais: canais, equipe: equipe,
    estoque: { valorCusto: valCusto, valorVenda: valVenda, pecas: pecasEst, cobertura: cobertura, vendidos30: vend30, zerados: zerados, baixos: baixos, ruptura: ruptura, topN: top.length, parado: parado, paradoDias: paradoDias },
    clientes: clientes, receber: receber, condicionais: condicionais, comissao: { estimada: com.estimada, aPagar: com.aPagar, semVendedor: com.semVendedor, semVendedorValor: com.semVendedorValor, semRegra: com.semRegra, status: com.status },
    pe: pe
  };
  out.alertas = storeAlerts_(out, G, prev30, cur);
  out.metas = metas; // v2.8/v2.9: metas, feriados e projeção do mês
  return out;
}

/* ---------- comissões ---------- */
function commissions_(comp, M, now) {
  const out = { estimada: 0, aPagar: 0, semVendedor: 0, semVendedorValor: 0, semRegra: true, porVendedor: {}, status: 'Aberta', porComp: {}, E: null };
  let E;
  try { E = comData_(); } catch (e) { out.erro = e.message; return out; }
  out.E = E;
  out.semRegra = !E.rules.some(function (r) { return r.status === 'Ativa'; });
  const R = comCompute_(E, comp);
  out.status = R.status;
  Object.keys(R.acc).forEach(function (id) { if (id.charAt(0) === '#') return; const a = R.acc[id]; const k = a.calc || commCalc_(a.rule, a.base); out.porVendedor[id] = { final: R.closed ? (a.aprovado || 0) : a.final, faixaTxt: k.faixaTxt }; out.estimada += R.closed ? (a.aprovado || 0) : a.final; });
  out.semVendedor = R.pend.length; out.semVendedorValor = R.pendValor;
  // saldo a pagar de competências fechadas
  Object.keys(E.apur).forEach(function (c) { (E.apur[c] || []).forEach(function (a) { if (a.seller) out.aPagar += Math.max(0, a.aprovado - paidOf_(E, c, a.seller)); }); });
  return out;
}
function commOfComp_(com, comp) {
  if (!com.E) return 0;
  if (com.porComp[comp] !== undefined) return com.porComp[comp];
  const R = comCompute_(com.E, comp); let v = 0;
  Object.keys(R.acc).forEach(function (id) { if (id.charAt(0) === '#') return; const a = R.acc[id]; v += R.closed ? (a.aprovado || 0) : a.final; });
  com.porComp[comp] = v; return v;
}

/* ---------- condicionais ---------- */
function condicionais_(now) {
  const t = T_(S.CND), ti = T_(S.CIT);
  const out = { abertos: 0, vencidos: 0, pecasFora: 0, valorFora: 0, conversao: null, lista: [] };
  if (!t.exists) return out;
  const today0 = dayStart_(fmt_(new Date(now), 'yyyy-MM-dd')).getTime();
  const items = {};
  ti.rows.forEach(function (r) { const no = str_(ti.g(r, 'Nº Condicional')); if (!no) return; const q = num_(ti.g(r, 'Qtd')), v = num_(ti.g(r, 'Qtd Vendida')), d = num_(ti.g(r, 'Qtd Devolvida'));
    const o = items[no] = items[no] || { qtd: 0, vend: 0, dev: 0, pendVal: 0, pend: 0 }; o.qtd += q; o.vend += v; o.dev += d; const p = Math.max(0, q - v - d); o.pend += p; o.pendVal += p * c_(ti.g(r, 'Preço Unit (R$)')); });
  let q90 = 0, v90 = 0; const d90 = today0 - 89 * 864e5;
  t.rows.forEach(function (r) {
    const no = str_(t.g(r, 'Nº Condicional')); if (!no) return; const st = str_(t.g(r, 'Status')); const it = items[no] || { qtd: 0, vend: 0, dev: 0, pend: 0, pendVal: 0 };
    const saida = ms_(t.g(r, 'Data Saída'));
    if (st === 'Aberto') {
      out.abertos++; out.pecasFora += it.pend; out.valorFora += it.pendVal;
      const pm = ms_(t.g(r, 'Prazo Devolução')); const venc = pm && pm < today0; if (venc) out.vencidos++;
      out.lista.push({ no: no, cliente: str_(t.g(r, 'Cliente')) || '—', pecas: it.pend, valor: it.pendVal, vencido: !!venc, diasAtraso: venc ? Math.floor((today0 - pm) / 864e5) : 0 });
    } else if (saida >= d90 && (it.vend + it.dev) > 0) { q90 += it.vend + it.dev; v90 += it.vend; }
  });
  out.lista.sort(function (a, b) { return b.diasAtraso - a.diasAtraso || b.valor - a.valor; }); out.lista = out.lista.slice(0, 10);
  out.conversao = q90 ? v90 / q90 : null;
  return out;
}

/* ============================================================================
 *  PONTO DE EQUILÍBRIO
 *  PE = Custos fixos ÷ Margem de contribuição %
 *  Margem de contribuição = vendas − custo das peças − impostos − taxas de cartão
 *                           − custo por venda − comissões − cashback resgatado
 * ========================================================================== */
function fixedCosts_(code, comp) {
  return custos_().filter(function (c) { return c.loja === code && (!c.ini || c.ini <= comp) && (!c.fim || c.fim >= comp); });
}
/** Parte dos custos compartilhados que cabe à loja no mês. */
function sharedShare_(code, comp, P, receitaPorLoja) {
  const G = P.grupo; const modo = str_(G.RATEIO).toUpperCase() || 'METADE'; const L = lojas_();
  if (modo === 'PERCENTUAL' && G.RATEIO_PCT_BRAVUS !== '' && G.RATEIO_PCT_BRAVUS !== null) { const b = Math.min(100, Math.max(0, num_(G.RATEIO_PCT_BRAVUS))) / 100; return code === 'bravus' ? b : 1 - b; }
  if (modo === 'FATURAMENTO' && receitaPorLoja) { const tot = sum_(L, function (x) { return Math.max(0, receitaPorLoja[x.code] || 0); }); if (tot > 0) return Math.max(0, receitaPorLoja[code] || 0) / tot; }
  return 1 / L.length;
}
/** Faturamento do mês das outras lojas (só para o rateio proporcional ao faturamento). */
function otherRevenue_(comp, M, now) {
  const out = {}; const keep = { ss: __ss, store: __store, cfg: __cfg, uname: __uname, tc: __tc };
  lojas_().forEach(function (L) {
    if (keep.store && L.code === keep.store.code) return;
    try { useStore_(L); const D = data_(); out[L.code] = kpis_(D, M.s, Math.min(M.e, now + 864e5)).receita; } catch (e) { out[L.code] = null; }
  });
  __ss = keep.ss; __store = keep.store; __cfg = keep.cfg; __uname = keep.uname; __tc = keep.tc;
  return out;
}
function feeCat_(forma, parc) {
  const f = normTxt_(forma);
  if (f.indexOf('debito') >= 0) return 'DEBITO';
  if (f.indexOf('pix') >= 0) return 'PIX';
  if (f.indexOf('link') >= 0) return 'LINK';
  if (f.indexOf('credito') >= 0 || f.indexOf('cartao') >= 0) return num_(parc) > 1 ? 'PARCELADO' : 'CREDITO';
  return null; // dinheiro, vale-troca, a receber, cashback: sem taxa
}
function breakEven_(L, comp, M, parcial, decorridos, now, D, cur, com, P, projW) {
  const PL = P[L.code]; const G = P.grupo;
  const faltando = [];
  const has = function (k) { return PL[k] !== '' && PL[k] !== null && PL[k] !== undefined; };
  // custos fixos
  const proprios = fixedCosts_(L.code, comp); const compart = fixedCosts_('compartilhado', comp);
  let share = 0, rateioTxt = '';
  if (compart.length) {
    let rec = null;
    if (str_(G.RATEIO).toUpperCase() === 'FATURAMENTO') { rec = otherRevenue_(comp, M, now); rec[L.code] = cur.receita; }
    share = sharedShare_(L.code, comp, P, rec);
    rateioTxt = (str_(G.RATEIO).toUpperCase() || 'METADE') + ' • ' + pctTxt_(share, 0);
  }
  const cfProprio = sum_(proprios, function (c) { return c.valor; });
  const cfCompart = Math.round(sum_(compart, function (c) { return c.valor; }) * share);
  const cf = cfProprio + cfCompart;
  if (!proprios.length && !compart.length) faltando.push('custos fixos');
  if (!has('IMPOSTO_PCT')) faltando.push('alíquota de imposto');
  ['TAXA_DEBITO_PCT', 'TAXA_CREDITO_PCT', 'TAXA_PARCELADO_PCT', 'TAXA_PIX_PCT'].forEach(function (k) { if (!has(k)) faltando.push(k === 'TAXA_DEBITO_PCT' ? 'taxa do débito' : k === 'TAXA_CREDITO_PCT' ? 'taxa do crédito à vista' : k === 'TAXA_PARCELADO_PCT' ? 'taxa do parcelado' : 'taxa do Pix'); });
  const modoCom = str_(PL.COMISSAO_MODO).toUpperCase() || 'SISTEMA';
  if (modoCom === 'PERCENTUAL' && !has('COMISSAO_PCT')) faltando.push('% de comissão');

  // margem de contribuição sobre a janela recente (padrão: 90 dias até o fim do período)
  const jan = Math.max(30, Math.min(365, num_(G.MARGEM_JANELA_DIAS) || 90));
  const fimJ = parcial ? Math.min(M.e, dayStart_(fmt_(new Date(now), 'yyyy-MM-dd')).getTime() + 864e5) : M.e;
  const iniJ = fimJ - jan * 864e5;
  const W0 = kpis_(D, iniJ, fimJ);
  const W = Object.assign({}, W0, { cmv: cmvAdj_(W0) }); // vendas importadas sem custo: CMV pela proporção da parte conhecida
  const base = W.receita;
  const fee = { DEBITO: num_(PL.TAXA_DEBITO_PCT), CREDITO: num_(PL.TAXA_CREDITO_PCT), PARCELADO: num_(PL.TAXA_PARCELADO_PCT), PIX: num_(PL.TAXA_PIX_PCT) };
  fee.LINK = has('TAXA_LINK_PCT') ? num_(PL.TAXA_LINK_PCT) : fee.CREDITO;
  const antecip = num_(PL.TAXA_ANTECIPACAO_PCT);
  let taxas = 0; const porTaxa = {};
  D.pays.filter(function (p) { return W._nos[p.no]; }).forEach(function (p) {
    const k = feeCat_(p.forma, p.parc); if (!k) return;
    let pc = fee[k] || 0; if ((k === 'CREDITO' || k === 'PARCELADO') && antecip) pc += antecip;
    const v = p.valor * pc / 100; taxas += v; porTaxa[k] = (porTaxa[k] || 0) + p.valor;
  });
  const imposto = base * num_(PL.IMPOSTO_PCT) / 100;
  const custoVenda = W.vendas * c_(PL.CUSTO_VENDA_RS) + base * num_(PL.CUSTO_VENDA_PCT) / 100;
  // comissão: % fixo, ou o valor calculado pelo módulo de comissões da loja nas competências da janela
  let comissao = 0, comissaoNota = '';
  if (modoCom === 'PERCENTUAL') comissao = base * num_(PL.COMISSAO_PCT) / 100;
  else {
    let cs = 0, rs = 0; let c = compOf_(iniJ + 864e5); const last = compOf_(fimJ - 1);
    while (c <= last) { const R = monthRange_(c); const rr = kpis_(D, R.s, Math.min(R.e, fimJ)).receita; cs += commOfComp_(com, c); rs += rr; c = compNext_(c); }
    comissao = rs > 0 ? base * cs / rs : 0;
    if (com.semRegra) comissaoNota = 'Nenhuma regra de comissão ativa no sistema da loja: comissão considerada R$ 0.';
  }
  const cashback = W.cashbackResgatado;
  const variaveis = imposto + taxas + custoVenda + comissao + cashback;
  const mc = base - W.cmv - variaveis;
  const mcPct = base > 0 ? mc / base : null;
  const metaLucro = c_(PL.META_LUCRO_RS); const metaPct = num_(PL.META_LUCRO_PCT) / 100;
  const out = {
    configurado: faltando.length === 0, faltando: faltando, custosFixos: cf, cfProprio: cfProprio, cfCompartilhado: cfCompart, rateio: rateioTxt,
    itens: proprios.map(function (c) { return { item: c.item, valor: c.valor }; }).concat(compart.map(function (c) { return { item: c.item + ' (compartilhado)', valor: Math.round(c.valor * share) }; })).sort(function (a, b) { return b.valor - a.valor; }),
    janela: { dias: jan, de: fmt_(new Date(iniJ), 'dd/MM/yyyy'), ate: fmt_(new Date(fimJ - 1), 'dd/MM/yyyy'), receita: base, vendas: W.vendas },
    composicao: base > 0 ? [
      { item: 'Custo das peças (CMV)', pct: W.cmv / base }, { item: 'Impostos', pct: imposto / base }, { item: 'Taxas de cartão e Pix', pct: taxas / base },
      { item: 'Comissões', pct: comissao / base }, { item: 'Custo por venda', pct: custoVenda / base }, { item: 'Cashback resgatado', pct: cashback / base }] : [],
    mcPct: mcPct, comissaoModo: modoCom, comissaoNota: comissaoNota, metaLucro: metaLucro, metaPct: metaPct > 0 ? metaPct : null, metaInviavel: false,
    pe: null, peMeta: null, realizado: cur.receita, falta: null, metaDiaria: null, projecao: null, lucro: null, margemSeguranca: null, atingidoEm: null, metaAtingidaEm: null,
    diasRestantes: parcial ? (projW ? projW.dias : M.dias - decorridos + 1) : 0, parcial: parcial
  };
  if (cf > 0 && mcPct !== null && mcPct > 0) {
    out.pe = Math.round(cf / mcPct);
    if (metaLucro > 0) out.peMeta = Math.round((cf + metaLucro) / mcPct);
    else if (metaPct > 0) { if (mcPct > metaPct) out.peMeta = Math.round(cf / (mcPct - metaPct)); else out.metaInviavel = true; }
    out.falta = Math.max(0, out.pe - cur.receita);
    // dia em que o acumulado passou do PE
    let acc = 0;
    for (let t = M.s; t < M.e; t += 864e5) {
      acc += dayRev_(D, cur, t);
      if (!out.atingidoEm && acc >= out.pe) out.atingidoEm = dm_(t + 12 * 36e5);
      if (out.peMeta && !out.metaAtingidaEm && acc >= out.peMeta) out.metaAtingidaEm = dm_(t + 12 * 36e5);
    }
    if (parcial) {
      out.projecao = projW ? projW.valor : Math.round(cur.receita / decorridos * M.dias);
      out.metaDiaria = out.diasRestantes > 0 ? Math.round(out.falta / out.diasRestantes) : out.falta;
      out.lucro = Math.round(out.projecao * mcPct - cf);
      out.margemSeguranca = out.projecao > 0 ? (out.projecao - out.pe) / out.projecao : null;
      out.ritmo = out.pe > 0 ? out.projecao / out.pe : null;
      if (out.peMeta) out.faltaMeta = Math.max(0, out.peMeta - cur.receita), out.metaDiariaMeta = out.diasRestantes > 0 ? Math.round(out.faltaMeta / out.diasRestantes) : out.faltaMeta;
    } else {
      out.lucro = Math.round(cur.receita * mcPct - cf);
      out.margemSeguranca = cur.receita > 0 ? (cur.receita - out.pe) / cur.receita : null;
    }
  }
  return out;
}

/* ============================================================================
 *  ALERTAS EM TEXTO (regras fixas; cada alerta mostra o número que o gerou)
 *  nivel: 'critico' | 'atencao' | 'info' | 'ok'
 * ========================================================================== */
function storeAlerts_(o, G, prev30, cur) {
  const A = []; const n = o.loja.nome;
  const add = function (nivel, area, texto) { A.push({ nivel: nivel, area: area, texto: texto, loja: o.loja.code }); };
  const pe = o.pe;
  // ponto de equilíbrio
  if (pe.custosFixos <= 0) add('atencao', 'Equilíbrio', 'Cadastre os custos fixos do ' + n + ' para ver o ponto de equilíbrio.');
  else if (pe.mcPct === null) add('info', 'Equilíbrio', n + ': ainda não há vendas suficientes para calcular a margem de contribuição.');
  else if (pe.mcPct <= 0) add('critico', 'Equilíbrio', n + ': a margem de contribuição está negativa (' + pctTxt_(pe.mcPct) + '). Cada venda está custando mais do que deixa — revise preços, descontos e taxas.');
  else if (pe.pe) {
    if (pe.faltando.length) add('atencao', 'Equilíbrio', n + ': o ponto de equilíbrio ainda está incompleto — falta informar ' + pe.faltando.join(', ') + '.');
    if (o.parcial) {
      if (pe.atingidoEm) add('ok', 'Equilíbrio', n + ' passou do ponto de equilíbrio em ' + pe.atingidoEm + '. Daqui até o fim do mês, cada R$ 100 vendidos deixam cerca de ' + money_(Math.round(10000 * pe.mcPct)) + ' de lucro.');
      else if (pe.projecao < pe.pe) add('critico', 'Equilíbrio', n + ' está ' + pctTxt_(1 - pe.ritmo, 0) + ' abaixo do ritmo necessário para o ponto de equilíbrio. Faltam ' + money0_(pe.falta) + ' em ' + pe.diasRestantes + ' dia(s) — ' + money0_(pe.metaDiaria) + ' por dia.');
      else add('info', 'Equilíbrio', 'No ritmo atual, ' + n + ' atinge o equilíbrio neste mês: faltam ' + money0_(pe.falta) + ' (' + money0_(pe.metaDiaria) + ' por dia em ' + pe.diasRestantes + ' dia(s)). Projeção do mês: ' + money0_(pe.projecao) + '.');
      if (pe.peMeta && pe.metaAtingidaEm) add('ok', 'Equilíbrio', n + ' bateu a meta de lucro do mês em ' + pe.metaAtingidaEm + '.');
      else if (pe.peMeta && pe.atingidoEm) add('info', 'Equilíbrio', n + ': para a meta de lucro' + (pe.metaPct ? ' de ' + pctTxt_(pe.metaPct, 0) + ' das vendas' : '') + ', faltam ' + money0_(pe.faltaMeta) + ' (' + money0_(pe.metaDiariaMeta) + ' por dia).');
    } else {
      add(pe.lucro >= 0 ? 'ok' : 'critico', 'Equilíbrio', n + ' fechou ' + o.label + ' com ' + (pe.lucro >= 0 ? 'lucro estimado de ' : 'prejuízo estimado de ') + money0_(Math.abs(pe.lucro)) + ' (vendas ' + money0_(pe.realizado) + ' × equilíbrio ' + money0_(pe.pe) + ').');
    }
  }
  if (pe.metaInviavel) add('atencao', 'Equilíbrio', n + ': a meta de lucro de ' + pctTxt_(pe.metaPct, 0) + ' das vendas é maior que a margem de contribuição (' + pctTxt_(pe.mcPct) + '). Com os preços e custos atuais, ela não é alcançável.');
  // a receber
  if (o.receber.vencido > 0) add('critico', 'Recebíveis', n + ': ' + money0_(o.receber.vencido) + ' a receber há mais de ' + o.receber.dias + ' dias, em ' + o.receber.clientesVencidos + ' cliente(s).');
  // condicionais
  if (o.condicionais.vencidos > 0) add('atencao', 'Condicional', n + ': ' + o.condicionais.vencidos + ' condiciona' + (o.condicionais.vencidos > 1 ? 'is vencidos' : 'l vencido') + ', com ' + o.condicionais.pecasFora + ' peça(s) e ' + money0_(o.condicionais.valorFora) + ' fora da loja no total.');
  // ruptura
  if (o.estoque.ruptura.length) add('atencao', 'Estoque', n + ': ' + o.estoque.ruptura.length + ' dos ' + o.estoque.topN + ' produtos mais vendidos nos últimos 30 dias estão zerados ou no mínimo — ' + o.estoque.ruptura.slice(0, 3).map(function (r) { return r.nome + (r.tam ? ' ' + r.tam : ''); }).join(', ') + (o.estoque.ruptura.length > 3 ? '…' : '') + '.');
  // estoque parado
  if (o.estoque.parado.valorCusto > 0 && o.estoque.valorCusto > 0) {
    const sh = o.estoque.parado.valorCusto / o.estoque.valorCusto; const c0 = o.estoque.parado.porCat[0];
    if (sh >= 0.1) add('atencao', 'Estoque', n + ': ' + money0_(o.estoque.parado.valorCusto) + ' em estoque (a custo) sem venda há mais de ' + o.estoque.paradoDias + ' dias — ' + pctTxt_(sh, 0) + ' do estoque' + (c0 ? ', principalmente ' + c0.cat : '') + '.');
  }
  // cobertura
  if (o.estoque.cobertura !== null) {
    if (o.estoque.cobertura < num_(G.COBERTURA_MIN_DIAS)) add('atencao', 'Estoque', n + ': no ritmo dos últimos 30 dias, o estoque dura só ' + o.estoque.cobertura + ' dias. Hora de planejar reposição.');
    else if (o.estoque.cobertura > num_(G.COBERTURA_MAX_DIAS)) add('info', 'Estoque', n + ': o estoque atual cobre ' + o.estoque.cobertura + ' dias de venda — acima de ' + num_(G.COBERTURA_MAX_DIAS) + ' dias indica excesso de compra.');
  }
  // desconto
  if (o.ult7 && o.ult7.vendas >= 3) {
    const lim = num_(G.DESCONTO_ALERTA_PCT) / 100;
    if (o.ult7.descPct > lim && o.ult7.descPct > prev30.descPct * 1.3) add('atencao', 'Margem', n + ': desconto médio dos últimos 7 dias subiu para ' + pctTxt_(o.ult7.descPct) + ' (antes: ' + pctTxt_(prev30.descPct) + ').');
  }
  // margem bruta
  if (o.kpis.vendas >= 5 && o.anterior.vendas >= 5 && o.anterior.margemBruta - o.kpis.margemBruta > 0.05) add('atencao', 'Margem', n + ': margem bruta caiu de ' + pctTxt_(o.anterior.margemBruta) + ' para ' + pctTxt_(o.kpis.margemBruta) + ' em relação a ' + o.anteriorLabel + '.');
  // trocas
  if (o.kpis.vendas >= 5 && o.kpis.trocasPct > num_(G.TROCAS_ALERTA_PCT) / 100) add('atencao', 'Vendas', n + ': trocas e devoluções somam ' + pctTxt_(o.kpis.trocasPct) + ' das vendas do mês.');
  // ticket e peças por venda
  const lv = num_(G.VARIACAO_ALERTA_PCT) / 100;
  if (o.kpis.vendas >= 5 && o.anterior.vendas >= 5) {
    const dt = pct_(o.kpis.ticket - o.anterior.ticket, o.anterior.ticket); const dp = pct_(o.kpis.pa - o.anterior.pa, o.anterior.pa);
    if (Math.abs(dt) >= lv) add(dt > 0 ? 'ok' : 'atencao', 'Vendas', n + ': ticket médio ' + (dt > 0 ? 'subiu ' : 'caiu ') + pctTxt_(Math.abs(dt), 0) + ' (' + money_(o.anterior.ticket) + ' → ' + money_(o.kpis.ticket) + ').');
    if (Math.abs(dp) >= lv) add(dp > 0 ? 'ok' : 'atencao', 'Vendas', n + ': peças por venda ' + (dp > 0 ? 'subiu' : 'caiu') + ' de ' + o.anterior.pa.toFixed(1).replace('.', ',') + ' para ' + o.kpis.pa.toFixed(1).replace('.', ',') + '.');
  }
  // comissões
  if (o.comissao.semVendedor > 0) add('info', 'Comissões', n + ': ' + o.comissao.semVendedor + ' venda(s) do mês sem vendedor responsável (' + money0_(o.comissao.semVendedorValor) + ') — ficam fora da comissão até a atribuição.');
  if (o.comissao.aPagar > 0) add('info', 'Comissões', n + ': ' + money0_(o.comissao.aPagar) + ' em comissões aprovadas ainda não pagas.');
  if (o.comissao.semRegra && o.equipe.length) add('info', 'Comissões', n + ': nenhuma regra de comissão cadastrada — as comissões aparecem zeradas.');
  const ord = { critico: 0, atencao: 1, info: 2, ok: 3 };
  return A.sort(function (a, b) { return ord[a.nivel] - ord[b.nivel]; });
}

/* ============================================================================
 *  CONFIGURAÇÕES (tela)
 * ========================================================================== */
function sheetId_(v) { const s = str_(v); const m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/); if (m) return m[1]; return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : ''; }
/** Liga a planilha de uma loja e confere se é um sistema PDV válido (somente leitura). */
/** Encerrar = o custo deixa de valer a partir do mês informado (mantém o histórico dos meses anteriores). */
/* ===== Núcleo copiado do sistema das lojas — APENAS leitura e cálculo. Gerado por build/extract.js (não editar à mão) ===== */
function num_(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v).trim().replace(/[R$\s%]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}
function isBlank_(v) { return v === null || v === undefined || String(v).trim() === ''; }
function c_(v) { const n = num_(v); return Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7)); }
function r_(cents) { return Math.round(cents) / 100; }
function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function code_(v) { return str_(v).replace(/\s+/g, ''); }
function fmt_(d, p) { return Utilities.formatDate(d, TZ, p); }
function ms_(d) { return d instanceof Date ? d.getTime() : (d ? new Date(d).getTime() : 0); }
function dayStart_(s) { // 'yyyy-MM-dd' no fuso da loja
  const off = Utilities.formatDate(new Date(), TZ, 'XXX');
  return new Date(s + 'T00:00:00' + (off === 'Z' ? '+00:00' : off));
}
function yes_(v) { return /^(sim|s|yes|true|1)$/i.test(str_(v)); }
function no_(v) { return /^(n[aã]o|n|no|false|0)$/i.test(str_(v)); }
function list_(v) { return str_(v).split(';').map(function (x) { return x.trim(); }).filter(String); }
function normTxt_(v) { return str_(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function payClass_(forma) {
  const f = str_(forma).toLowerCase();
  if (f.indexOf('vale') >= 0) return 'Vale-troca';
  if (f.indexOf('receber') >= 0 || f.indexOf('fiado') >= 0) return 'Pendente';
  if (f.indexOf('créd') >= 0 || f.indexOf('cred') >= 0 || f.indexOf('link') >= 0) return 'A liquidar (operadora)';
  return 'Recebido';
}
function perfil_(v) { const s = normTxt_(v).toUpperCase(); return s === 'ADMIN' || s === 'ADMINISTRADOR' ? 'ADMIN' : /^SUPERVISOR/.test(s) ? 'SUPERVISOR' : 'VENDEDOR'; }
function respName_(id, fallback) {
  id = str_(id).toLowerCase(); if (!id) return '';
  if (!__uname) { __uname = {}; users_().forEach(function (u) { __uname[u.user] = u.nome; }); }
  return __uname[id] || str_(fallback) || id;
}
function products_() {
  const t = T_(S.PROD);
  const list = [];
  t.rows.forEach(function (r, i) {
    const skuRaw = t.g(r, 'ID/SKU');
    const sku = str_(skuRaw);
    if (!sku) return;
    const custo = c_(t.g(r, 'Custo Unit (R$)'));
    const adic = c_(t.g(r, 'Custos Adicionais (R$)'));
    const mkRaw = t.g(r, 'Markup');
    const mk = num_(mkRaw);
    // Preço de Venda = (Custo Unit + Custos Adicionais) × Markup, arredondado a centavos (v3.1)
    const preco = (mk > 0 && custo > 0) ? Math.round((num_(t.g(r, 'Custo Unit (R$)')) + num_(t.g(r, 'Custos Adicionais (R$)'))) * mk * 100 + 1e-7) : 0;
    const promo = c_(t.g(r, 'Preço Promocional (R$)'));
    const minimo = c_(t.g(r, 'Preço Mínimo (R$)'));
    const statusTxt = str_(t.g(r, 'Status')) || 'Ativo';
    list.push({
      i: i, skuRaw: skuRaw, sku: sku, code: code_(t.g(r, 'Código de Barras')), nome: str_(t.g(r, 'Produto')),
      cat: str_(t.g(r, 'Categoria')), marca: str_(t.g(r, 'Marca/Fornecedor')), cor: str_(t.g(r, 'Cor')),
      tam: str_(t.g(r, 'Tamanho')), gen: str_(t.g(r, 'Gênero')), cadastro: ms_(t.g(r, 'Data Cadastro')),
      custo: custo, adic: adic, custoTotal: custo + adic, markup: mk, preco: preco,
      promo: promo, minimo: minimo,
      efetivo: (promo > 0 && (preco === 0 || promo < preco)) ? promo : preco,
      estIni: num_(t.g(r, 'Estoque Inicial')),
      estMin: isBlank_(t.g(r, 'Estoque Mínimo')) ? null : num_(t.g(r, 'Estoque Mínimo')),
      ativo: !/^inativo/i.test(statusTxt), status: statusTxt,
      obs: str_(t.g(r, 'Observações')), vendaOriginal: c_(t.g(r, 'Venda Total Original (R$)')),
      desc: str_(t.g(r, 'Descrição')), fornecedor: str_(t.g(r, 'Fornecedor')), ref: str_(t.g(r, 'Referência')),
      origemCod: str_(t.g(r, 'Origem do Código')), etqImp: num_(t.g(r, 'Etiquetas Impressas')), etqUlt: ms_(t.g(r, 'Última Etiqueta')),
      ncm: str_(t.g(r, 'NCM')), cest: str_(t.g(r, 'CEST')), cfop: str_(t.g(r, 'CFOP')), origemMerc: str_(t.g(r, 'Origem Mercadoria')),
      cst: str_(t.g(r, 'CST/CSOSN')), unidade: str_(t.g(r, 'Unidade'))
    });
  });
  return list;
}
function stockMap_(prods, tMov) {
  const m = {};
  prods.forEach(function (p) { m[p.sku] = p.estIni; });
  const t = tMov || T_(S.MOV);
  t.rows.forEach(function (r) {
    const sku = str_(t.g(r, 'ID/SKU'));
    if (sku in m) m[sku] += num_(t.g(r, 'Quantidade'));
  });
  return m;
}
function minStock_(p, cfg) { return p.estMin !== null ? p.estMin : num_(cfg.ESTOQUE_MINIMO_PADRAO); }
function data_() {
  const tVen = T_(S.VEN), tIte = T_(S.ITE), tPag = T_(S.PAG), tDev = T_(S.DEV), tMov = T_(S.MOV);
  const sales = tVen.rows.map(function (r) {
    return {
      no: str_(tVen.g(r, 'Nº Venda')), t: ms_(tVen.g(r, 'Data/Hora')), vend: respName_(str_(tVen.g(r, 'ID Vendedor Responsável')), str_(tVen.g(r, 'Vendedor Responsável'))) || str_(tVen.g(r, 'Vendedor')),
      vendId: str_(tVen.g(r, 'ID Vendedor Responsável')).toLowerCase(), operador: str_(tVen.g(r, 'Vendedor')), cliente: str_(tVen.g(r, 'Cliente')),
      tel: str_(tVen.g(r, 'Telefone/WhatsApp')), pecas: num_(tVen.g(r, 'Qtd Peças')), sub: c_(tVen.g(r, 'Subtotal (R$)')), desc: c_(tVen.g(r, 'Desconto (R$)')),
      descPct: num_(tVen.g(r, 'Desconto %')), motivo: str_(tVen.g(r, 'Motivo Desconto')), autor: str_(tVen.g(r, 'Autorizado Por')),
      total: c_(tVen.g(r, 'Total (R$)')), receb: c_(tVen.g(r, 'Recebido (R$)')), pend: c_(tVen.g(r, 'Pendente (R$)')), sit: str_(tVen.g(r, 'Situação Pagamento')),
      status: str_(tVen.g(r, 'Status')), formas: str_(tVen.g(r, 'Formas Pagamento')), cmv: c_(tVen.g(r, 'CMV (R$)')), bairro: str_(tVen.g(r, 'Bairro')),
      cancelEm: ms_(tVen.g(r, 'Cancelado Em')), cancelPor: str_(tVen.g(r, 'Cancelado Por')), cancelMotivo: str_(tVen.g(r, 'Motivo Cancelamento')),
      canal: str_(tVen.g(r, 'Canal da Venda')) || 'Não informado', como: str_(tVen.g(r, 'Como Conheceu')), cliente_id: str_(tVen.g(r, 'ID Cliente')),
      cbUsado: c_(tVen.g(r, 'Cashback Usado (R$)')), cbGerado: c_(tVen.g(r, 'Cashback Gerado (R$)')), leg: isLegacy_(tVen.g(r, 'Chave Requisição')),
      descTipo: str_(tVen.g(r, 'Tipo Desconto')), descInf: tVen.g(r, 'Desconto Informado'), fiscal: str_(tVen.g(r, 'Status Fiscal'))
    };
  }).filter(function (s) { return s.no; });
  const valid = {}; sales.forEach(function (s) { valid[s.no] = s; });
  const items = tIte.rows.map(function (r) {
    return { no: str_(tIte.g(r, 'Nº Venda')), sku: str_(tIte.g(r, 'ID/SKU')), nome: str_(tIte.g(r, 'Produto')), cat: str_(tIte.g(r, 'Categoria')), cor: str_(tIte.g(r, 'Cor')), desc: c_(tIte.g(r, 'Desconto Rateado (R$)')), vend: str_(tIte.g(r, 'Vendedor')), marca: str_(tIte.g(r, 'Marca/Fornecedor')), tam: str_(tIte.g(r, 'Tamanho')), qtd: num_(tIte.g(r, 'Qtd')), sub: c_(tIte.g(r, 'Subtotal (R$)')), liq: c_(tIte.g(r, 'Total Líquido (R$)')), custo: c_(tIte.g(r, 'Custo Total (R$)')) };
  }).filter(function (x) { return valid[x.no]; }); // ignora itens órfãos (sem cabeçalho)
  const pays = tPag.rows.map(function (r) {
    return { no: str_(tPag.g(r, 'Nº Venda')), t: ms_(tPag.g(r, 'Data/Hora')), forma: str_(tPag.g(r, 'Forma')), valor: c_(tPag.g(r, 'Valor (R$)')), parc: str_(tPag.g(r, 'Parcelas')), sit: str_(tPag.g(r, 'Situação')), recEm: ms_(tPag.g(r, 'Recebido Em')), obs: str_(tPag.g(r, 'Observações')) };
  }).filter(function (x) { return valid[x.no]; });
  // v2.7: parte vendida "a receber" (fiado) de cada venda — só entra no faturamento quando recebida
  pays.forEach(function (p) { if (p.sit === 'Pendente') valid[p.no].fiado = (valid[p.no].fiado || 0) + p.valor; });
  const devs = tDev.rows.map(function (r) {
    return { id: str_(tDev.g(r, 'ID Devolução')), t: ms_(tDev.g(r, 'Data/Hora')), no: str_(tDev.g(r, 'Nº Venda Origem')), tipo: str_(tDev.g(r, 'Tipo')), sku: str_(tDev.g(r, 'ID/SKU')), nome: str_(tDev.g(r, 'Produto')), qtd: num_(tDev.g(r, 'Qtd')), valor: c_(tDev.g(r, 'Valor Total (R$)')), custo: c_(tDev.g(r, 'Custo Total (R$)')), reemb: str_(tDev.g(r, 'Reembolso')), resp: str_(tDev.g(r, 'Responsável')), cb: c_(tDev.g(r, 'Cashback Devolvido (R$)')) };
  }).filter(function (x) { return x.id; });
  return { sales: sales, items: items, pays: pays, devs: devs, tMov: tMov };
}
function range_(start, end) {
  const s = dayStart_(start).getTime(); const e = dayStart_(end).getTime() + 864e5;
  if (!(e > s)) throw new Error('Período inválido.');
  return { s: s, e: e, days: Math.round((e - s) / 864e5) };
}
function kpis_(D, s, e, canal) {
  const inCanal = function (x) { return !canal || x.canal === canal; };
  const S_ = D.sales.filter(function (x) { return x.status === 'Concluída' && !x.leg && x.t >= s && x.t < e && inCanal(x); });
  const nos = {}; S_.forEach(function (x) { nos[x.no] = 1; });
  const sum = function (a, f) { return a.reduce(function (z, x) { return z + f(x); }, 0); };
  const saleCanal = {}; D.sales.forEach(function (x) { saleCanal[x.no] = x.canal; });
  const devs = D.devs.filter(function (d) { return d.t >= s && d.t < e && (!canal || saleCanal[d.no] === canal); });
  const bruto = sum(S_, function (x) { return x.sub; }), desc = sum(S_, function (x) { return x.desc; }), vendasTotal = sum(S_, function (x) { return x.total; });
  const devVal = sum(devs, function (d) { return d.valor; }), devCusto = sum(devs, function (d) { return d.custo; });
  // v2.7: venda a receber (fiado) entra no faturamento só quando é recebida, no mês do recebimento (com o custo proporcional)
  const saleBy = {}; D.sales.forEach(function (x) { saleBy[x.no] = x; });
  const fiadoVend = sum(S_, function (x) { return x.fiado || 0; });
  const fiadoCmv = sum(S_, function (x) { return x.fiado && x.total > 0 ? Math.round(x.cmv * x.fiado / x.total) : 0; });
  const quit = D.pays.filter(function (p) { const x = saleBy[p.no]; return p.obs === 'Quitação de pendência' && x && x.status === 'Concluída' && p.recEm >= s && p.recEm < e && inCanal(x); });
  const fiadoRec = sum(quit, function (p) { return p.valor; });
  // v2.9: "a receber anterior ao sistema" não tem custo registrado: estima pelo CMV médio das vendas do período
  const cmvMedio = (function () { const t = sum(S_, function (x) { return x.total; }); return t > 0 ? sum(S_, function (x) { return x.cmv; }) / t : 0; })();
  const fiadoRecCmv = sum(quit, function (p) { const x = saleBy[p.no]; return x.leg ? Math.round(p.valor * cmvMedio) : (x.total > 0 ? Math.round(x.cmv * p.valor / x.total) : 0); });
  const liq = vendasTotal - fiadoVend + fiadoRec;
  const cmv = sum(S_, function (x) { return x.cmv; }) - fiadoCmv + fiadoRecCmv - devCusto;
  const pecas = sum(S_, function (x) { return x.pecas; }) - sum(devs, function (d) { return d.qtd; });
  const pays = D.pays.filter(function (p) { return nos[p.no] && p.t >= s && p.t < e; });
  const byClass = {}; pays.forEach(function (p) { byClass[p.sit] = (byClass[p.sit] || 0) + p.valor; });
  // Recebimentos efetivos no período (inclui quitação de pendências de vendas antigas)
  const concl = {}; D.sales.forEach(function (x) { if (x.status === 'Concluída') concl[x.no] = 1; });
  const recebidosPeriodo = D.pays.filter(function (p) { return p.sit === 'Recebido' && concl[p.no] && p.recEm >= s && p.recEm < e; });
  const receita = liq - devVal;
  // cashback: o valor usado é BENEFÍCIO concedido (não é dinheiro recebido) e reduz o lucro
  const cbRes = sum(S_, function (x) { return x.cbUsado; }) - sum(devs, function (d) { return d.cb; });
  const cbGer = sum(S_, function (x) { return x.cbGerado; });
  const lucro = receita - cmv - cbRes;
  return {
    vendas: S_.length, pecas: pecas, bruto: bruto, desconto: desc, liquido: liq, devolucoes: devVal, receita: receita,
    vendasTotal: vendasTotal, vendidoFiado: fiadoVend, fiadoRecebido: fiadoRec,
    ticket: S_.length ? Math.round(vendasTotal / S_.length) : 0, precoMedio: pecas > 0 ? Math.round(receita / pecas) : 0,
    cmv: cmv, lucro: lucro, margem: receita > 0 ? lucro / receita : 0,
    cashbackResgatado: cbRes, cashbackGerado: cbGer, valorPago: receita - cbRes,
    descPct: bruto ? desc / bruto : 0,
    vendasComDesconto: S_.filter(function (x) { return x.desc > 0; }).length,
    descMedio: (function () { const c = S_.filter(function (x) { return x.desc > 0; }); return c.length ? c.reduce(function (a, x) { return a + (x.sub ? x.desc / x.sub : 0); }, 0) / c.length : 0; })(),
    recebidoAvista: sum(recebidosPeriodo, function (p) { return p.valor; }),
    cartaoLiquidar: byClass['A liquidar (operadora)'] || 0, pendente: sum(S_, function (x) { return x.pend; }),
    valeUsado: byClass['Vale-troca'] || 0,
    canceladas: D.sales.filter(function (x) { return x.status === 'Cancelada' && x.t >= s && x.t < e; }).length,
    trocas: devs.filter(function (d) { return d.tipo === 'Troca'; }).reduce(function (a, d) { return a + d.qtd; }, 0),
    devolucoesQtd: devs.filter(function (d) { return d.tipo === 'Devolução'; }).reduce(function (a, d) { return a + d.qtd; }, 0),
    _sales: S_, _nos: nos, _devs: devs, _concl: concl
  };
}
const COM_MODELOS = { PROGRESSIVO: 'Modelo A — progressivo: cada % vale só para a parte das vendas dentro da sua faixa', FAIXA_ATINGIDA: 'Modelo B — faixa atingida: o % da faixa alcançada vale para toda a base do mês' };
const COM_BASES = { BRUTO: 'Valor bruto dos produtos (antes do desconto)', LIQUIDO: 'Valor líquido após descontos', RECEBIDO: 'Valor efetivamente recebido (desconta o que está “a receber”)' };
function compOk_(c) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(str_(c)); }
function compOf_(ms) { return fmt_(new Date(ms), 'yyyy-MM'); }
function compNext_(c) { let y = Number(c.slice(0, 4)), m = Number(c.slice(5, 7)) + 1; if (m > 12) { m = 1; y++; } return y + '-' + ('0' + m).slice(-2); }
function compPrev_(c) { let y = Number(c.slice(0, 4)), m = Number(c.slice(5, 7)) - 1; if (m < 1) { m = 12; y--; } return y + '-' + ('0' + m).slice(-2); }
function compLabel_(c) { return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(c.slice(5, 7)) - 1] + '/' + c.slice(0, 4); }
function compList_(a, b) { const out = []; let c = a; while (c <= b && out.length < 36) { out.push(c); c = compNext_(c); } return out; }
function compBack_(c, n) { for (let i = 0; i < n; i++) c = compPrev_(c); return c; }
function compCell_(v) { return v instanceof Date ? fmt_(v, 'yyyy-MM') : str_(v).replace(/^'/, '').slice(0, 7); }
const META_PESOS_PADRAO = '0;0,8;0,8;1;1,25;1,5;2';
function metaPesos_(cfg) {
  const parse = function (s) { const a = str_(s).split(';').map(function (x) { return num_(x); }); return a.length === 7 && a.every(function (x) { return x >= 0; }) && a.some(function (x) { return x > 0; }) ? a : null; };
  return parse(cfg.META_PESOS_DIA) || parse(META_PESOS_PADRAO);
}
function metaFolgas_(cfg) {
  const out = {};
  list_(cfg.META_DIAS_SEM_META).forEach(function (x) { let m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) { out[x] = 1; return; } m = x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) out[m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2)] = 1; });
  return out;
}
function goalPlan_(meta, w, r, T) {
  const N = w.length; const wFrom = new Array(N + 1).fill(0);
  for (let d = N - 1; d >= 0; d--) wFrom[d] = wFrom[d + 1] + w[d];
  let RT = 0; for (let d = 0; d < Math.min(T, N); d++) RT += r[d];
  const out = []; let before = 0;
  for (let d = 0; d < N; d++) {
    const base = d < T ? before : RT, W = d < T ? wFrom[d] : wFrom[Math.min(T, N)];
    out.push(W > 0 && w[d] > 0 ? Math.round(Math.max(0, meta - base) * w[d] / W) : 0);
    before += r[d];
  }
  return out;
}
function goalDaily_(D, M, N) {
  const idx = function (t) { const i = Math.floor((t - M.s) / 864e5); return i >= 0 && i < N ? i : -1; };
  const loja = new Array(N).fill(0), by = {};
  const add = function (id, i, v) { if (i < 0) return; loja[i] += v; if (id) { const a = by[id] = by[id] || new Array(N).fill(0); a[i] += v; } };
  const sale = {}; D.sales.forEach(function (x) { sale[x.no] = x; });
  D.sales.forEach(function (x) { if (x.status === 'Concluída') add(x.vendId, idx(x.t), x.total - (x.fiado || 0)); });
  D.pays.forEach(function (p) { const x = sale[p.no]; if (p.obs === 'Quitação de pendência' && x && x.status === 'Concluída') add(x.vendId, idx(p.recEm), p.valor); });
  D.devs.forEach(function (d) { const x = sale[d.no]; if (x && (x.status === 'Concluída' || x.status === 'Cancelada')) add(x.vendId, idx(d.t), -d.valor); });
  return { loja: loja, by: by };
}
function goalViews_(meta, w, r, T, M, N, folga) {
  const m = goalPlan_(meta, w, r, T);
  const today = T >= 0 && T < N ? T : -1;
  const sum = function (a, i, j) { let s = 0; for (let k = i; k <= j; k++) s += a[k]; return s; };
  const box = function (i, j, rot) {
    const mt = sum(m, i, j), vd = sum(r, i, j);
    return { rotulo: rot, de: i + 1, ate: j + 1, meta: r_(mt), vendido: r_(vd), falta: r_(Math.max(0, mt - vd)), pct: mt > 0 ? vd / mt : null,
      fase: j < T ? 'passado' : (i > T ? 'futuro' : 'atual') };
  };
  const dm = function (i) { return fmt_(new Date(M.s + i * 864e5 + 12 * 36e5), 'dd/MM'); };
  const dias = []; for (let i = 0; i < N; i++) {
    const dt = new Date(M.s + i * 864e5 + 12 * 36e5);
    dias.push({ dia: i + 1, data: fmt_(dt, 'dd/MM'), dow: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dt.getUTCDay()], peso: w[i], folga: !!folga[i],
      meta: r_(m[i]), vendido: r_(r[i]), pct: m[i] > 0 ? r[i] / m[i] : null, fase: i < T ? 'passado' : (i === T ? 'hoje' : 'futuro') });
  }
  const semanas = []; let ini = 0;
  for (let i = 0; i < N; i++) { const isSun = dias[i].dow === 'dom'; if (isSun || i === N - 1) { semanas.push(box(ini, i, dm(ini) + ' a ' + dm(i))); ini = i + 1; } }
  const q1 = box(0, Math.min(14, N - 1), '1ª quinzena (01 a 15)'), q2 = box(15, N - 1, '2ª quinzena (16 a ' + N + ')');
  const mes = box(0, N - 1, 'Mês'); mes.meta = r_(meta); mes.falta = r_(Math.max(0, meta - sum(r, 0, N - 1))); mes.pct = meta > 0 ? sum(r, 0, N - 1) / meta : null;
  const cur = today >= 0 ? today : (T >= N ? N - 1 : 0);
  return {
    hoje: today >= 0 ? box(today, today, 'Hoje') : null,
    semana: semanas.find(function (s) { return cur + 1 >= s.de && cur + 1 <= s.ate; }) || null,
    quinzena: cur < 15 ? q1 : q2, mes: mes, dias: dias, semanas: semanas, quinzenas: [q1, q2]
  };
}
function goals_(D, cfg, us, comp, now) {
  const M = monthRange_(comp); const N = Math.round((M.e - M.s) / 864e5);
  const T = now < M.s ? 0 : (now >= M.e ? N : Math.floor((now - M.s) / 864e5));
  const DW = dayWeights_(cfg, M.s, N); const pesos = DW.pesos, folgas = metaFolgas_(cfg), w = DW.w, folga = DW.folga;
  const R = goalDaily_(D, M, N);
  const sumA = function (a) { return a.reduce(function (z, v) { return z + v; }, 0); };
  const metaLoja = c_(cfg.META_MENSAL_LOJA);
  const vend = us.filter(function (x) { return x.ativo && x.meta > 0; }).map(function (x) {
    const g = goalViews_(x.meta, w, R.by[x.user] || new Array(N).fill(0), T, M, N, folga);
    const rv = R.by[x.user] || new Array(N).fill(0);
    return { id: x.user, nome: x.nome, perfil: x.perfil, metaMes: r_(x.meta), hoje: g.hoje, semana: g.semana, quinzena: g.quinzena, mes: g.mes, dias: g.dias.map(function (d) { return { meta: d.meta, vendido: d.vendido }; }),
      projecao: projPub_(projecao_(w, rv, T), x.meta, sumA(rv)) };
  }).sort(function (a, b) { return (b.mes.pct || 0) - (a.mes.pct || 0); });
  return {
    comp: comp, label: compLabel_(comp), atualizadoEm: fmt_(new Date(now), 'dd/MM HH:mm'), mesAtual: T >= 0 && T < N,
    pesos: pesos, folgas: Object.keys(folgas).filter(function (k) { return k.slice(0, 7) === comp; }).map(function (k) { return k.split('-').reverse().join('/'); }),
    loja: metaLoja > 0 ? (function () { const g = goalViews_(metaLoja, w, R.loja, T, M, N, folga); g.dias.forEach(function (d, i) { d.feriado = DW.nome[i]; }); return g; })() : null, metaLoja: r_(metaLoja),
    projecao: projPub_(projecao_(w, R.loja, T), metaLoja, sumA(R.loja)),
    feriados: DW.nome.map(function (nm, i) { return nm ? { data: fmt_(new Date(M.s + i * 864e5 + 12 * 36e5), 'dd/MM'), nome: nm } : null; }).filter(Boolean),
    vendidoMes: r_(R.loja.reduce(function (a, v) { return a + v; }, 0)), vendedores: vend
  };
}
const LEG_PREFIX = 'LEG|';
function isLegacy_(chave) { return str_(chave).indexOf(LEG_PREFIX) === 0; }
const FERIADOS_FIXOS = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'],
  ['09-07', 'Independência do Brasil'], ['09-30', 'Abolição em Mossoró'], ['10-03', 'Mártires de Cunhaú e Uruaçu (RN)'],
  ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'],
  ['12-13', 'Santa Luzia (Mossoró)'], ['12-25', 'Natal']];
function pascoa_(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
function feriados_(y) {
  const o = {}; const iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
  FERIADOS_FIXOS.forEach(function (f) { o[y + '-' + f[0]] = f[1]; });
  const p = pascoa_(y);
  o[iso(p - 48 * 864e5)] = 'Carnaval (segunda)'; o[iso(p - 47 * 864e5)] = 'Carnaval (terça)'; o[iso(p - 2 * 864e5)] = 'Sexta-feira Santa';
  return o;
}
function dateSet_(v) {
  const out = {};
  list_(v).forEach(function (x) { let m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) { out[x] = 1; return; } m = x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) out[m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2)] = 1; });
  return out;
}
function dayWeights_(cfg, s, N) {
  const pesos = metaPesos_(cfg), folgas = metaFolgas_(cfg), abre = dateSet_(cfg.META_DIAS_COM_META);
  const usaFer = str_(cfg.META_FERIADOS).toUpperCase() !== 'NAO' && str_(cfg.META_FERIADOS).toUpperCase() !== 'NÃO';
  const ferAno = {};
  const w = [], folga = [], nome = [];
  for (let i = 0; i < N; i++) {
    const dt = new Date(s + i * 864e5 + 12 * 36e5); const k = fmt_(dt, 'yyyy-MM-dd'); const y = Number(k.slice(0, 4));
    if (usaFer && !ferAno[y]) ferAno[y] = feriados_(y);
    const fer = usaFer && !abre[k] ? (ferAno[y][k] || '') : '';
    const f = !!folgas[k] || !!fer;
    folga.push(f); nome.push(fer || (folgas[k] ? 'Loja fechada' : '')); w.push(f ? 0 : pesos[dt.getUTCDay()]);
  }
  return { w: w, folga: folga, nome: nome, pesos: pesos };
}
function projecao_(w, r, T) {
  const N = w.length; const tot = r.reduce(function (a, v) { return a + v; }, 0);
  if (T >= N) return { valor: tot, ritmo: 0, diasRestantes: 0, base: 'mes_encerrado' };
  if (T < 0) return { valor: 0, ritmo: 0, diasRestantes: w.filter(function (x) { return x > 0; }).length, base: 'mes_futuro' };
  // o ritmo vem só dos dias com loja aberta (venda em dia fechado soma no total, mas não infla o ritmo)
  let before = 0, beforeOpen = 0, Wb = 0, Wa = 0, dr = 0;
  for (let i = 0; i < T; i++) { before += r[i]; if (w[i] > 0) { beforeOpen += r[i]; Wb += w[i]; } }
  for (let i = T + 1; i < N; i++) { Wa += w[i]; if (w[i] > 0) dr++; }
  const rate = Math.max(0, Wb >= 1 ? beforeOpen / Wb : (Wb + w[T] > 0 ? (beforeOpen + r[T]) / (Wb + w[T]) : 0));
  const hoje = Math.max(r[T], rate * w[T]);
  return { valor: Math.round(before + hoje + rate * Wa), ritmo: Math.round(rate), diasRestantes: dr + (w[T] > 0 ? 1 : 0), base: Wb >= 1 ? 'ate_ontem' : 'hoje' };
}
function projPub_(p, meta, vendido) {
  return { valor: r_(p.valor), ritmoDia: r_(p.ritmo), diasRestantes: p.diasRestantes, vendido: r_(vendido), meta: r_(meta),
    pctMeta: meta > 0 ? p.valor / meta : null, falta: r_(Math.max(0, meta - vendido)), base: p.base };
}
function faixasIn_(arr) { return (arr || []).map(function (f) { return { de: c_(f.de), ate: isBlank_(f.ate) || f.ate === null ? null : c_(f.ate), pct: num_(f.pct) }; }); }
function faixasOut_(arr) { return (arr || []).map(function (f) { return { de: r_(f.de), ate: f.ate === null ? null : r_(f.ate), pct: f.pct }; }); }
function comRules_() {
  const t = T_(S.CRG);
  return t.rows.map(function (r, i) {
    let fx = []; try { fx = JSON.parse(str_(t.g(r, 'Faixas')) || '[]'); } catch (e) { fx = []; }
    return { i: i, id: str_(t.g(r, 'ID Regra')), nome: str_(t.g(r, 'Nome')), escopo: str_(t.g(r, 'Escopo')).toUpperCase() || 'GERAL', alvo: str_(t.g(r, 'Alvo')),
      modelo: str_(t.g(r, 'Modelo')).toUpperCase(), base: str_(t.g(r, 'Base')).toUpperCase(), faixas: faixasIn_(fx),
      abater: !no_(t.g(r, 'Abater Devoluções')), filtroCat: str_(t.g(r, 'Filtro Categorias')).toUpperCase() || 'TODAS', cats: list_(t.g(r, 'Categorias')),
      ini: compCell_(t.g(r, 'Vigência Início')), fim: compCell_(t.g(r, 'Vigência Fim')), status: str_(t.g(r, 'Status')) || 'Ativa', versao: num_(t.g(r, 'Versão')) || 1,
      criadoEm: ms_(t.g(r, 'Criado Em')), criadoPor: str_(t.g(r, 'Criado Por')), atualizadoEm: ms_(t.g(r, 'Atualizado Em')), atualizadoPor: str_(t.g(r, 'Atualizado Por')), obs: str_(t.g(r, 'Observações')) };
  }).filter(function (x) { return x.id; });
}
function ruleParse_(json) {
  if (!json) return null; let o; try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return null; }
  if (!o) return null; o.faixas = faixasIn_(o.faixas); o.cats = o.cats || []; return o;
}
function ruleFor_(E, sellerId, comp) {
  const u = E.users[sellerId];
  const act = E.rules.filter(function (r) { return r.status === 'Ativa' && r.ini && r.ini <= comp && (!r.fim || r.fim >= comp); });
  return act.find(function (r) { return r.escopo === 'VENDEDOR' && r.alvo.toLowerCase() === sellerId; }) ||
    (u && u.equipe ? act.find(function (r) { return r.escopo === 'EQUIPE' && normTxt_(r.alvo) === normTxt_(u.equipe); }) : null) ||
    act.find(function (r) { return r.escopo === 'GERAL'; }) || null;
}
function commCalc_(R, base) {
  const out = { com: 0, faixa: -1, pct: 0, pctEfetivo: 0, faixaTxt: 'Sem regra vigente', proxima: null, maxima: false, semRegra: !R };
  if (!R || !R.faixas || !R.faixas.length) return out;
  const F = R.faixas, b = Math.max(0, base);
  let idx = F.findIndex(function (f) { return b >= f.de && (f.ate === null || b <= f.ate); });
  if (idx < 0) idx = b < F[0].de ? 0 : F.length - 1;
  let com;
  if (R.modelo === 'FAIXA_ATINGIDA') com = b * F[idx].pct / 100;
  else { com = 0; F.forEach(function (f) { const top = f.ate === null ? Infinity : f.ate + 1; com += Math.max(0, Math.min(b, top) - f.de) * f.pct / 100; }); }
  out.com = Math.round(com + 1e-9); out.faixa = idx; out.pct = F[idx].pct; out.pctEfetivo = b > 0 ? out.com / b : 0;
  out.faixaTxt = 'Faixa ' + (idx + 1) + ' • ' + String(F[idx].pct).replace('.', ',') + '%';
  const nx = F[idx + 1];
  if (nx) {
    const nxCom = R.modelo === 'FAIXA_ATINGIDA' ? Math.round(nx.de * nx.pct / 100) : null;
    out.proxima = { de: nx.de, pct: nx.pct, falta: Math.max(0, nx.de - b), progresso: nx.de > 0 ? Math.min(1, b / nx.de) : 1, faixa: idx + 1, comNoInicio: nxCom };
  } else out.maxima = true;
  return out;
}
function sellerCorrections_() {
  const t = T_(S.CVC);
  return t.rows.map(function (r) {
    return { id: str_(t.g(r, 'ID Correção')), t: ms_(t.g(r, 'Data/Hora')), no: str_(t.g(r, 'Nº Venda')), oldId: str_(t.g(r, 'ID Anterior')).toLowerCase(), oldNome: str_(t.g(r, 'Vendedor Anterior')),
      newId: str_(t.g(r, 'ID Novo')).toLowerCase(), newNome: str_(t.g(r, 'Vendedor Novo')), motivo: str_(t.g(r, 'Motivo')), por: str_(t.g(r, 'Responsável')),
      comp: compCell_(t.g(r, 'Competência Venda')), fechada: yes_(t.g(r, 'Competência Fechada')) };
  }).filter(function (x) { return x.id; }).sort(function (a, b) { return a.t - b.t; });
}
function comData_() {
  const cfg = cfg_(); const U = users_(); const users = {}; U.forEach(function (u) { users[u.user] = u; });
  const tVen = T_(S.VEN), tIte = T_(S.ITE), tDev = T_(S.DEV), tPag = T_(S.PAG);
  const sales = [], byNo = {};
  tVen.rows.forEach(function (r) {
    const no = str_(tVen.g(r, 'Nº Venda')); if (!no) return; const t = ms_(tVen.g(r, 'Data/Hora'));
    const s = { no: no, t: t, comp: compOf_(t), status: str_(tVen.g(r, 'Status')), cancelEm: ms_(tVen.g(r, 'Cancelado Em')),
      seller: str_(tVen.g(r, 'ID Vendedor Responsável')).toLowerCase(), sellerNome: str_(tVen.g(r, 'Vendedor Responsável')), operador: str_(tVen.g(r, 'Vendedor')),
      cliente: str_(tVen.g(r, 'Cliente')), total: c_(tVen.g(r, 'Total (R$)')), sub: c_(tVen.g(r, 'Subtotal (R$)')), desc: c_(tVen.g(r, 'Desconto (R$)')),
      pend: c_(tVen.g(r, 'Pendente (R$)')), pecas: num_(tVen.g(r, 'Qtd Peças')), items: [], devs: [], recs: [], corr: [], leg: isLegacy_(tVen.g(r, 'Chave Requisição')) };
    sales.push(s); byNo[no] = s;
  });
  tIte.rows.forEach(function (r) { const s = byNo[str_(tIte.g(r, 'Nº Venda'))]; if (!s) return; s.items.push({ sku: str_(tIte.g(r, 'ID/SKU')), cat: str_(tIte.g(r, 'Categoria')), qtd: num_(tIte.g(r, 'Qtd')), sub: c_(tIte.g(r, 'Subtotal (R$)')), liq: c_(tIte.g(r, 'Total Líquido (R$)')) }); });
  tDev.rows.forEach(function (r) { const s = byNo[str_(tDev.g(r, 'Nº Venda Origem'))]; if (!s || !str_(tDev.g(r, 'ID Devolução'))) return; s.devs.push({ id: str_(tDev.g(r, 'ID Devolução')), tipo: str_(tDev.g(r, 'Tipo')), t: ms_(tDev.g(r, 'Data/Hora')), sku: str_(tDev.g(r, 'ID/SKU')), qtd: num_(tDev.g(r, 'Qtd')), valor: c_(tDev.g(r, 'Valor Total (R$)')) }); });
  tPag.rows.forEach(function (r) { if (str_(tPag.g(r, 'Observações')) !== 'Quitação de pendência') return; const s = byNo[str_(tPag.g(r, 'Nº Venda'))]; if (!s) return; s.recs.push({ t: ms_(tPag.g(r, 'Recebido Em')) || ms_(tPag.g(r, 'Data/Hora')), valor: c_(tPag.g(r, 'Valor (R$)')) }); });
  const corr = sellerCorrections_(); corr.forEach(function (c) { const s = byNo[c.no]; if (s) s.corr.push(c); });
  // competências
  const comps = {}; const tC = T_(S.CCP);
  tC.rows.forEach(function (r, i) { const c = compCell_(tC.g(r, 'Competência')); if (!compOk_(c)) return; comps[c] = { i: i, status: str_(tC.g(r, 'Status')) || 'Aberta', fechadoEm: ms_(tC.g(r, 'Fechado Em')), fechadoPor: str_(tC.g(r, 'Fechado Por')), confEm: ms_(tC.g(r, 'Conferência Em')), confPor: str_(tC.g(r, 'Conferência Por')), total: c_(tC.g(r, 'Total Aprovado (R$)')), obs: str_(tC.g(r, 'Observações')) }; });
  // apurações fechadas (fotografia)
  const apur = {}, apurSale = {}, apurRule = {}; const tA = T_(S.CAP);
  tA.rows.forEach(function (r) {
    const c = compCell_(tA.g(r, 'Competência')); if (!compOk_(c)) return; const sid = str_(tA.g(r, 'ID Vendedor')).toLowerCase();
    let det = []; try { det = JSON.parse(str_(tA.g(r, 'Detalhe')) || '[]'); } catch (e) { det = []; }
    const R = ruleParse_(str_(tA.g(r, 'Regra')));
    const row = { seller: sid, nome: str_(tA.g(r, 'Vendedor')), vendas: num_(tA.g(r, 'Vendas')), pecas: num_(tA.g(r, 'Peças')), bruto: c_(tA.g(r, 'Bruto (R$)')), desc: c_(tA.g(r, 'Descontos (R$)')),
      liq: c_(tA.g(r, 'Líquido (R$)')), ded: c_(tA.g(r, 'Deduções (R$)')), pos: c_(tA.g(r, 'Ajustes Pós-Fechamento (R$)')), base: c_(tA.g(r, 'Base (R$)')), faixaTxt: str_(tA.g(r, 'Faixa')),
      pct: num_(tA.g(r, 'Percentual')), com: c_(tA.g(r, 'Comissão Calculada (R$)')), manual: c_(tA.g(r, 'Ajustes Manuais (R$)')), aprovado: c_(tA.g(r, 'Comissão Aprovada (R$)')),
      ruleId: str_(tA.g(r, 'ID Regra')), ruleVer: num_(tA.g(r, 'Versão Regra')), rule: R, det: det };
    (apur[c] = apur[c] || []).push(row);
    apurRule[c] = apurRule[c] || {}; apurRule[c][sid] = R;
    apurSale[c] = apurSale[c] || {}; det.forEach(function (d) { apurSale[c][d[0]] = { seller: sid, base: c_(d[1]) }; });
  });
  const ajustes = []; const tJ = T_(S.CAJ);
  tJ.rows.forEach(function (r, i) { const id = str_(tJ.g(r, 'ID Ajuste')); if (!id) return; ajustes.push({ i: i, id: id, t: ms_(tJ.g(r, 'Data/Hora')), comp: compCell_(tJ.g(r, 'Competência')), seller: str_(tJ.g(r, 'ID Vendedor')).toLowerCase(), nome: str_(tJ.g(r, 'Vendedor')), valor: c_(tJ.g(r, 'Valor (R$)')), motivo: str_(tJ.g(r, 'Motivo')), ref: str_(tJ.g(r, 'Referência')), por: str_(tJ.g(r, 'Responsável')), status: str_(tJ.g(r, 'Status')) || 'Ativo' }); });
  const pags = []; const tP = T_(S.CPG);
  tP.rows.forEach(function (r, i) { const id = str_(tP.g(r, 'ID Pagamento')); if (!id) return; pags.push({ i: i, id: id, data: ms_(tP.g(r, 'Data Pagamento')), comp: compCell_(tP.g(r, 'Competência')), seller: str_(tP.g(r, 'ID Vendedor')).toLowerCase(), nome: str_(tP.g(r, 'Vendedor')), valor: c_(tP.g(r, 'Valor (R$)')), forma: str_(tP.g(r, 'Forma')), obs: str_(tP.g(r, 'Observações')), regEm: ms_(tP.g(r, 'Registrado Em')), regPor: str_(tP.g(r, 'Registrado Por')), status: str_(tP.g(r, 'Status')) || 'Ativo', estEm: ms_(tP.g(r, 'Estornado Em')), estPor: str_(tP.g(r, 'Estornado Por')), estMotivo: str_(tP.g(r, 'Motivo Estorno')) }); });
  return { cfg: cfg, U: U, users: users, sales: sales, byNo: byNo, comps: comps, apur: apur, apurSale: apurSale, apurRule: apurRule, ajustes: ajustes, pags: pags, rules: comRules_(),
    policy: str_(cfg.COMISSAO_EVENTOS_POS_FECHAMENTO).toUpperCase() === 'MANUAL' ? 'MANUAL' : 'MES_DO_EVENTO', cache: {} };
}
function compStatus_(E, c) { return E.comps[c] ? E.comps[c].status : 'Aberta'; }
function isClosed_(E, c) { return compStatus_(E, c) === 'Fechada'; }
function sellerName_(E, id) { return id ? (E.users[id] ? E.users[id].nome : id) : '(sem vendedor)'; }
function eligItem_(R, it) {
  if (!R || R.filtroCat === 'TODAS' || !R.cats || !R.cats.length) return true;
  const inCat = R.cats.some(function (c) { return normTxt_(c) === normTxt_(it.cat); });
  return R.filtroCat === 'SOMENTE' ? inCat : !inCat;
}
function saleUnits_(s, R) {
  const items = s.items.length ? s.items : [{ sku: '', cat: '', qtd: s.pecas || 1, sub: s.sub, liq: s.total }];
  const u = { bruto: 0, liq: 0, pecas: 0, by: {} };
  items.forEach(function (it) { if (!eligItem_(R, it)) return; u.bruto += it.sub; u.liq += it.liq; u.pecas += it.qtd; const k = it.sku; const o = u.by[k] = u.by[k] || { q: 0, sub: 0, liq: 0 }; o.q += it.qtd; o.sub += it.sub; o.liq += it.liq; });
  u.ratio = s.total > 0 ? Math.max(0, s.total - s.pend) / s.total : 1;
  return u;
}
function baseOf_(R, sub, liq, ratio) { const b = R ? R.base : 'LIQUIDO'; return b === 'BRUTO' ? sub : b === 'RECEBIDO' ? Math.round(liq * ratio) : liq; }
function devValue_(R, U, d) { const o = U.by[d.sku] || (U.by[''] && !d.sku ? U.by[''] : null); if (!o || !o.q) return 0; return baseOf_(R, Math.round(o.sub / o.q * d.qtd), Math.round(o.liq / o.q * d.qtd), U.ratio); }
function saleCalc_(s, R, ate) {
  const U = saleUnits_(s, R); const abater = R ? R.abater : true;
  const base0 = baseOf_(R, U.bruto, U.liq, U.ratio);
  let ded = 0; const devs = [];
  if (abater) s.devs.forEach(function (d) { if (ate && d.t > ate) return; const v = devValue_(R, U, d); if (v) { ded += v; devs.push({ id: d.id, tipo: d.tipo, valor: v }); } });
  return { bruto: U.bruto, desc: U.bruto - U.liq, liq: U.liq, pecas: U.pecas, base0: base0, ded: ded, base: base0 - ded, devs: devs, ratio: U.ratio };
}
function respAt_(s, t) {
  let id = s.seller;
  for (let i = s.corr.length - 1; i >= 0; i--) { if (s.corr[i].t > t) id = s.corr[i].oldId; else break; }
  return id;
}
function postCloseEvents_(E) {
  if (E.cache.pos) return E.cache.pos;
  const out = [];
  E.sales.forEach(function (s) {
    const H = s.comp; if (!isClosed_(E, H)) return;
    const cH = E.comps[H].fechadoEm; const at = E.apurSale[H] && E.apurSale[H][s.no];
    if (!at) return; // cancelada antes do fechamento: nada a ajustar
    const R = (E.apurRule[H] || {})[at.seller] || null;
    const U = saleUnits_(s, R);
    const evs = [];
    if (!R || R.abater) s.devs.forEach(function (d) { if (d.t > cH) evs.push({ t: d.t, k: 'dev', v: -devValue_(R, U, d), ref: d.id, tipo: d.tipo === 'Troca' ? 'Troca' : 'Devolução' }); });
    if (R && R.base === 'RECEBIDO') { const frac = s.total > 0 ? U.liq / s.total : 0; s.recs.forEach(function (x) { if (x.t > cH) evs.push({ t: x.t, k: 'rec', v: Math.round(x.valor * frac), tipo: 'Recebimento de pendência' }); }); }
    s.corr.forEach(function (c) { if (c.t > cH) evs.push({ t: c.t, k: 'cor', to: c.newId, tipo: 'Correção de vendedor', ref: c.id }); });
    if (s.status === 'Cancelada' && s.cancelEm > cH) evs.push({ t: s.cancelEm, k: 'can', tipo: 'Cancelamento' });
    evs.sort(function (a, b) { return a.t - b.t; });
    let seller = at.seller, run = at.base;
    const push = function (e, sid, v, tipo) { if (!v) return; out.push({ comp: compOf_(e.t), t: e.t, seller: sid, valor: v, tipo: tipo, venda: s.no, compOrigem: H, ref: e.ref || '' }); };
    evs.forEach(function (e) {
      if (e.k === 'dev' || e.k === 'rec') { push(e, seller, e.v, e.tipo); run += e.v; }
      else if (e.k === 'cor') { if (seller) push(e, seller, -run, 'Correção de vendedor (saída)'); push(e, e.to, run, 'Correção de vendedor (entrada)'); seller = e.to; }
      else if (e.k === 'can') { push(e, seller, -run, 'Cancelamento'); run = 0; }
    });
  });
  E.cache.pos = out;
  return out;
}
function blankAcc_(E, id, comp, R) {
  return { id: id, nome: sellerName_(E, id), equipe: E.users[id] ? E.users[id].equipe : '', vendas: 0, canceladas: 0, pecas: 0, bruto: 0, desc: 0, liq: 0, ded: 0, pos: 0, base: 0,
    manual: 0, lines: [], events: [], ajustes: [], rule: R === undefined ? ruleFor_(E, id, comp) : R };
}
function comCompute_(E, comp, live) {
  const key = comp + (live ? '!' : '');
  if (E.cache[key]) return E.cache[key];
  const status = compStatus_(E, comp); const closed = status === 'Fechada' && !live;
  const acc = {}; const pend = []; let pendValor = 0;
  const get = function (id) { return acc[id] || (acc[id] = blankAcc_(E, id, comp)); };
  if (closed) {
    (E.apur[comp] || []).forEach(function (a) {
      if (!a.seller) { pend.length = a.vendas; pendValor = a.liq; return; }
      const o = blankAcc_(E, a.seller, comp, a.rule);
      ['vendas', 'pecas', 'bruto', 'desc', 'liq', 'ded', 'pos', 'base', 'manual'].forEach(function (k) { o[k] = a[k]; });
      o.calc = { com: a.com, pct: a.pct, faixaTxt: a.faixaTxt, faixa: -1, pctEfetivo: a.base > 0 ? a.com / a.base : 0, proxima: null, maxima: false, semRegra: !a.rule };
      if (a.rule) { const k = commCalc_(a.rule, a.base); o.calc.faixa = k.faixa; o.calc.proxima = k.proxima; o.calc.maxima = k.maxima; }
      o.com = a.com; o.final = a.aprovado; o.aprovado = a.aprovado; o.det = a.det; o.ruleVer = a.ruleVer;
      acc[a.seller] = o;
    });
  } else {
    E.sales.forEach(function (s) {
      if (s.leg) { // v2.9: a receber anterior ao sistema — comissão sobre o que foi recebido no mês
        if (s.status !== 'Concluída' || !s.seller || s.seller.charAt(0) === '#') return;
        s.recs.forEach(function (x) {
          if (compOf_(x.t) !== comp) return;
          const a = get(s.seller); a.bruto += x.valor; a.liq += x.valor; a.base += x.valor;
          a.lines.push({ no: s.no, t: x.t, status: 'Concluída', anterior: true, operador: s.operador, cliente: s.cliente, bruto: x.valor, desc: 0, liq: x.valor, ded: 0, base: x.valor });
        });
        return;
      }
      if (s.comp !== comp) return;
      if (!s.seller) { if (s.status === 'Concluída') { const c = saleCalc_(s, null); pend.push({ no: s.no, t: s.t, operador: s.operador, cliente: s.cliente, liq: c.liq }); pendValor += c.liq; } return; }
      const a = get(s.seller);
      if (s.status !== 'Concluída') { a.canceladas++; a.lines.push({ no: s.no, t: s.t, status: s.status, operador: s.operador, cliente: s.cliente, bruto: 0, desc: 0, liq: 0, ded: 0, base: 0 }); return; }
      const c = saleCalc_(s, a.rule);
      a.vendas++; a.pecas += c.pecas; a.bruto += c.bruto; a.desc += c.desc; a.liq += c.liq; a.ded += c.ded; a.base += c.base;
      a.lines.push({ no: s.no, t: s.t, status: s.status, operador: s.operador, cliente: s.cliente, bruto: c.bruto, desc: c.desc, liq: c.liq, ded: c.ded, base: c.base, devs: c.devs });
    });
    postCloseEvents_(E).forEach(function (e) {
      if (e.comp !== comp || !e.seller) return;
      const a = get(e.seller); a.events.push(e);
      if (E.policy !== 'MANUAL') { a.pos += e.valor; a.base += e.valor; }
    });
    E.ajustes.forEach(function (j) { if (j.comp === comp && j.status === 'Ativo' && j.seller) { const a = get(j.seller); a.manual += j.valor; a.ajustes.push(j); } });
    Object.keys(acc).forEach(function (id) { const a = acc[id]; a.calc = commCalc_(a.rule, a.base); a.com = a.calc.com; a.final = a.com + a.manual; a.aprovado = 0; });
  }
  const out = { comp: comp, status: status, closed: status === 'Fechada', acc: acc, pend: pend, pendValor: pendValor };
  E.cache[key] = out;
  return out;
}
function paidOf_(E, comp, seller) { return E.pags.reduce(function (a, p) { return a + (p.status === 'Ativo' && p.comp === comp && p.seller === seller ? p.valor : 0); }, 0); }

/* ============================================================================
 *  PAGAMENTO DA EQUIPE (v1.1) — fechamento do mês: salário, comissão por % de
 *  atingimento da meta individual (vendas nas DUAS lojas, pelo vendedor
 *  responsável), adiantamentos, INSS/IRRF da funcionária e total a pagar.
 *  Nada é gravado nas planilhas das lojas: os dados ficam nas Propriedades da Wilma.
 * ========================================================================== */
/* Tabelas oficiais 2026 (valores em centavos). INSS: Portaria Interministerial MPS/MF nº 13/2026.
   IRRF: tabela da Lei 15.191/2025 + redução mensal da Lei 15.270/2025. */
const INSS_2026 = [[162100, 7.5], [290284, 9], [435427, 12], [847555, 14]];
const IRRF_2026 = [[242880, 0, 0], [282665, 7.5, 18216], [375105, 15, 39416], [466468, 22.5, 67549], [null, 27.5, 90873]];
const IRRF_DEP = 18959, IRRF_SIMPLIFICADO = 60720;
const FAIXAS_ATING_PADRAO = [{ de: 0, pct: 0 }, { de: 80, pct: 1 }, { de: 100, pct: 2 }, { de: 120, pct: 3 }];

function inss_(bruto) {
  let resto = Math.max(0, bruto), ant = 0, v = 0;
  INSS_2026.forEach(function (f) { const faixa = Math.max(0, Math.min(bruto, f[0]) - ant); v += faixa * f[1] / 100; ant = f[0]; });
  return Math.round(v + 1e-9);
}
/** IRRF mensal 2026: deduz o maior entre (INSS + dependentes) e o desconto simplificado; aplica a redução da Lei 15.270. */
function irrf_(bruto, inss, dependentes) {
  const legal = inss + (dependentes || 0) * IRRF_DEP;
  const ded = Math.max(legal, IRRF_SIMPLIFICADO);
  const base = Math.max(0, bruto - ded);
  const f = IRRF_2026.find(function (x) { return x[0] === null || base <= x[0]; });
  let imp = Math.max(0, Math.round(base * f[1] / 100 - f[2]));
  let red = 0;
  if (bruto <= 500000) red = Math.min(imp, 31289);
  else if (bruto <= 735000) red = Math.max(0, Math.round(97862 - 0.133145 * bruto));
  red = Math.min(red, imp);
  return { valor: imp - red, base: base, deducao: ded, simplificado: ded === IRRF_SIMPLIFICADO && legal < IRRF_SIMPLIFICADO, antesReducao: imp, reducao: red };
}
function equipe_() { return (pget_('WILMA_EQUIPE', []) || []); }
function folhaMes_(comp) { const m = pget_('WILMA_FOLHA_' + comp, null) || {}; m.metas = m.metas || {}; m.lanc = m.lanc || {}; m.pago = m.pago || {}; return m; }
function folhaMesPut_(comp, m) { pput_('WILMA_FOLHA_' + comp, m); }
function pctAting_(faixas, ating) { // ating em % (ex.: 104,3)
  let p = 0; faixas.forEach(function (f) { if (ating + 1e-9 >= f.de) p = f.pct; }); return p;
}
function dia_(s) { return s ? Number(String(s).slice(8, 10)) : 0; }
/** Dias trabalhados no mês, na conta de 30 dias (mês comercial). */
function diasMes_(emp, comp) {
  let ini = 1, fim = 30;
  if (emp.admissao && emp.admissao.slice(0, 7) === comp) ini = Math.min(30, dia_(emp.admissao));
  if (emp.desligamento && emp.desligamento.slice(0, 7) === comp) fim = Math.min(30, dia_(emp.desligamento));
  return Math.max(0, fim - ini + 1);
}
function empNoMes_(emp, comp) {
  if (emp.admissao && emp.admissao.slice(0, 7) > comp) return false;
  if (emp.desligamento && emp.desligamento.slice(0, 7) < comp) return false;
  return true;
}
/** Vendas da competência por vendedor responsável, numa loja. Mesma regra do faturamento das lojas:
    venda concluída entra pelo valor recebido na hora (descontos já abatidos); fiado entra quando é pago;
    troca/devolução abate no mês em que acontece. */
function baseVendasLoja_(L, comp) {
  useStore_(L);
  const E = comData_(); const M = monthRange_(comp);
  const by = {}; const users = {};
  E.U.forEach(function (u) { users[u.user] = u.nome; });
  const acc = function (id, nm) { return by[id] || (by[id] = { id: id, nome: id ? (id.charAt(0) === '#' ? (nm || id) + ' (marcada sem comissão)' : (users[id] || nm || id)) : '(sem vendedor)', vendas: 0, pecas: 0, vendido: 0, fiadoRecebido: 0, devolucoes: 0, base: 0, linhas: [] }); };
  const inMes = function (t) { return t >= M.s && t < M.e; };
  // parte de cada venda que ficou "a receber" (fiado) no dia da venda — a linha original continua Pendente mesmo depois de quitada
  const fiadoOrig = {}; const tP = T_(S.PAG);
  tP.rows.forEach(function (r) {
    const no = str_(tP.g(r, 'Nº Venda')); if (!no || str_(tP.g(r, 'Observações')) === 'Quitação de pendência') return;
    const forma = normTxt_(tP.g(r, 'Forma'));
    if (str_(tP.g(r, 'Situação')) === 'Pendente' || forma.indexOf('fiado') >= 0 || forma.indexOf('receber') >= 0) fiadoOrig[no] = (fiadoOrig[no] || 0) + c_(tP.g(r, 'Valor (R$)'));
  });
  E.sales.forEach(function (s) {
    if (s.status !== 'Concluída') return;
    const nm = s.sellerNome; const id = s.seller ? (s.seller.charAt(0) === '#' ? '#' + normTxt_(nm) : s.seller) : '';
    if (s.leg) { s.recs.forEach(function (x) { if (!inMes(x.t)) return; const a = acc(id, nm); a.fiadoRecebido += x.valor; a.base += x.valor; a.linhas.push({ t: x.t, no: s.no, tipo: 'Recebido (a receber anterior ao sistema)', valor: x.valor, cliente: s.cliente }); }); return; }
    const U = saleUnits_(s, null);
    U.ratio = s.total > 0 ? Math.max(0, Math.min(1, (s.total - (fiadoOrig[s.no] || 0)) / s.total)) : 1;
    if (inMes(s.t)) {
      const v = Math.round(U.liq * U.ratio);
      const a = acc(id, nm); a.vendas++; a.pecas += U.pecas; a.vendido += v; a.base += v;
      a.linhas.push({ t: s.t, no: s.no, tipo: U.ratio < 1 ? 'Venda (parte paga na hora)' : 'Venda', valor: v, cliente: s.cliente });
    }
    const frac = s.total > 0 ? U.liq / s.total : 0;
    s.recs.forEach(function (x) { if (!inMes(x.t)) return; const v = Math.round(x.valor * frac); const a = acc(id, nm); a.fiadoRecebido += v; a.base += v; a.linhas.push({ t: x.t, no: s.no, tipo: 'Fiado recebido', valor: v, cliente: s.cliente }); });
    s.devs.forEach(function (d) { if (!inMes(d.t)) return; const v = devValue_(null, U, d); if (!v) return; const a = acc(id, nm); a.devolucoes += v; a.base -= v; a.linhas.push({ t: d.t, no: s.no, tipo: d.tipo === 'Troca' ? 'Troca' : 'Devolução', valor: -v, cliente: s.cliente }); });
  });
  Object.keys(by).forEach(function (k) { by[k].linhas.sort(function (a, b) { return a.t - b.t; }); });
  return { by: by, users: E.U.filter(function (u) { return u.user; }).map(function (u) { return { user: u.user, nome: u.nome, ativo: u.ativo }; }) };
}
function calcEmpWilma_(emp, comp, mes, regras, bases) {
  const lanc = mes.lanc[emp.id] || {};
  const dias = diasMes_(emp, comp);
  const salarioMes = Math.round(emp.salario * dias / 30);
  const faltas = Number(lanc.faltas) || 0, dsr = Number(lanc.dsr) || 0;
  const descFaltas = Math.round(emp.salario / 30 * (faltas + dsr));
  // vendas nas duas lojas
  const porLoja = []; let base = 0;
  Object.keys(bases).forEach(function (code) {
    const sid = (emp.vend || {})[code]; if (!sid) return;
    const b = bases[code].by[sid]; if (!b) { porLoja.push({ loja: code, id: sid, vendas: 0, vendido: 0, fiadoRecebido: 0, devolucoes: 0, base: 0, linhas: [] }); return; }
    porLoja.push({ loja: code, id: sid, vendas: b.vendas, pecas: b.pecas, vendido: b.vendido, fiadoRecebido: b.fiadoRecebido, devolucoes: b.devolucoes, base: b.base, linhas: b.linhas.map(function (l) { return [l.t, l.no, l.tipo, l.valor, l.cliente]; }) });
    base += b.base;
  });
  base = Math.max(0, base);
  const meta = mes.metas[emp.id] !== undefined ? Math.round(mes.metas[emp.id]) : Math.round(emp.meta || 0);
  const ating = meta > 0 ? base / meta * 100 : 0;
  const pctCom = emp.comissiona && meta > 0 ? pctAting_(regras.faixas, ating) : 0;
  const comissao = Math.round(base * pctCom / 100);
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
  // próxima faixa
  const prox = regras.faixas.find(function (f) { return f.de > ating + 1e-9; });
  return { id: emp.id, nome: emp.nome, cargo: emp.cargo, loja: emp.loja, salario: emp.salario, dias: dias, salarioMes: salarioMes, faltas: faltas, dsr: dsr, descFaltas: descFaltas,
    porLoja: porLoja, base: base, meta: meta, ating: ating, pctCom: pctCom, comissiona: !!emp.comissiona, comissao: comissao,
    proxFaixa: prox && meta > 0 ? { de: prox.de, pct: prox.pct, falta: Math.max(0, Math.round(meta * prox.de / 100) - base) } : null,
    bonus: bonus, outros: outros, adiant: adiant, totBonus: totBonus, totOutros: totOutros, totAdiant: totAdiant,
    bruto: bruto, inss: inss, inssCalc: inssCalc, inssManual: inss !== inssCalc, irrf: irrf, irrfCalc: ir.valor, irrfManual: irrf !== ir.valor, ir: ir, dependentes: emp.dependentes || 0,
    fgts: Math.round(bruto * 0.08), aPagar: aPagar, desligamento: emp.desligamento || '', admissao: emp.admissao || '' };
}
/** Tela "Pagamento da equipe": tudo do mês. */
function getFolha(token, comp) {
  const me = guard_(token);
  const now = Date.now(); const cur = compOf_(now);
  comp = compOk_(comp) && comp <= cur ? comp : cur;
  const mes = folhaMes_(comp); const regras = folhaRegras_();
  const eq = equipe_();
  const lojasL = lojas_().filter(function (L) { return L.id; });
  const bases = {}, usuariosLoja = {}, erros = [];
  lojasL.forEach(function (L) { try { const b = baseVendasLoja_(L, comp); bases[L.code] = b; usuariosLoja[L.code] = b.users; } catch (e) { erros.push(L.nome + ': ' + e.message); } });
  const ativos = eq.filter(function (e) { return empNoMes_(e, comp) && (e.ativo !== false || (e.desligamento && e.desligamento.slice(0, 7) >= comp)); });
  let linhas;
  if (mes.fechado) linhas = mes.fechado.snap.map(function (l) { const det = pget_('WILMA_FOLHA_' + comp + '_V_' + l.id, null); if (det) l.porLoja.forEach(function (p, i) { p.linhas = det[i] || []; }); return l; });
  else linhas = ativos.map(function (e) { return calcEmp_(e, comp, mes, regras, bases); });
  linhas.forEach(function (l) { l.pago = mes.pago[l.id] || null; });
  // vendas de quem não está na equipe (não comissionadas) e sem vendedor
  const mapeados = {}; eq.forEach(function (e) { Object.keys(e.vend || {}).forEach(function (c) { if (e.vend[c]) mapeados[c + '|' + e.vend[c]] = 1; }); });
  const outras = [];
  Object.keys(bases).forEach(function (code) { Object.keys(bases[code].by).forEach(function (id) { if (mapeados[code + '|' + id]) return; const b = bases[code].by[id]; if (!b.base && !b.vendas) return; outras.push({ loja: code, id: id, nome: b.nome, vendas: b.vendas, base: b.base }); }); });
  const tot = { aPagar: 0, pago: 0, comissao: 0, adiant: 0, inss: 0, irrf: 0, bruto: 0, fgts: 0 };
  linhas.forEach(function (l) { tot.aPagar += l.aPagar; tot.comissao += l.comissao; tot.adiant += l.totAdiant; tot.inss += l.inss; tot.irrf += l.irrf; tot.bruto += l.bruto; tot.fgts += l.fgts; if (l.pago) tot.pago += l.aPagar; });
  return { comp: comp, atual: cur, mesEmAndamento: comp === cur, fechado: mes.fechado ? { em: mes.fechado.em, por: mes.fechado.por } : null,
    linhas: linhas, tot: tot, outras: outras, erros: erros, regras: regras,
    equipe: eq, fichas: eq.reduce(function (o, e) { o[e.id] = fichaResumo_(e.id); return o; }, {}), usuariosLoja: usuariosLoja, lojas: lojasL.map(function (L) { return { code: L.code, nome: L.nome, cor: L.cor }; }),
    souAdmin: me.perfil === 'ADMIN', tabelas: { inss: INSS_2026, irrf: IRRF_2026, dep: IRRF_DEP, simplificado: IRRF_SIMPLIFICADO } };
}
function centsIn_(v) { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) : NaN; }
function dataOk_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(str_(s)); }
function folhaAberta_(comp) { const m = folhaMes_(comp); if (m.fechado) throw new Error('O mês de ' + compLabel_(comp) + ' já foi fechado. Para mudar algo, reabra o mês.'); return m; }
/** Cadastro de funcionário (inclui ou altera). */
/** Traz os funcionários cadastrados nos sistemas das lojas (aba Funcionários) e liga ao vendedor de cada loja pelo nome. */
function importEquipe(token) {
  const me = guard_(token);
  const L = equipe_(); const novos = []; const usersBy = {};
  lojas_().filter(function (x) { return x.id; }).forEach(function (Lj) {
    useStore_(Lj); usersBy[Lj.code] = users_();
    const t = T_('Funcionarios'); if (!t.exists) return;
    t.rows.forEach(function (r) {
      const nome = str_(t.g(r, 'Nome')); if (!nome) return;
      if (L.concat(novos).some(function (x) { return normTxt_(x.nome) === normTxt_(nome); })) return;
      const dt = function (v) { if (typeof v === 'number' && v > 0) v = new Date(Math.round((v - 25569) * 864e5) + 12 * 36e5); return v instanceof Date ? fmt_(v, 'yyyy-MM-dd') : ''; };
      const st = str_(t.g(r, 'Status')); const des = dt(t.g(r, 'Desligamento')); const adm = dt(t.g(r, 'Admissão'));
      novos.push({ id: 'F' + Date.now().toString(36) + novos.length, nome: nome, cargo: str_(t.g(r, 'Cargo')), loja: Lj.code, salario: c_(t.g(r, 'Salário (R$)')), meta: 0,
        admissao: adm, desligamento: des, dependentes: 0, comissiona: true,
        ativo: !/deslig|inativ/i.test(st) || !!des, vend: {}, criadoEm: Date.now() });
    });
  });
  // liga ao vendedor de cada loja pelo nome (o usuário confere depois)
  const words = function (s) { return normTxt_(s).split(/\s+/).filter(function (w) { return w.length >= 4; }); };
  novos.forEach(function (e) {
    Object.keys(usersBy).forEach(function (code) {
      const w = words(e.nome);
      const u = usersBy[code].find(function (x) { return normTxt_(x.nome) === normTxt_(e.nome); }) || usersBy[code].find(function (x) { const xw = words(x.nome); return xw.some(function (a) { return w.indexOf(a) >= 0; }); });
      if (u) e.vend[code] = u.user;
    });
  });
  if (!novos.length) return { ok: true, incluidos: 0 };
  return withLock_(function () { pput_('WILMA_EQUIPE', equipe_().concat(novos)); __me = me; hist_('Equipe importada dos sistemas', novos.map(function (x) { return x.nome; }).join(', ')); return { ok: true, incluidos: novos.length }; });
}
/** Lançamentos do mês para uma pessoa: faltas, DSR, meta do mês, INSS/IRRF corrigidos. */
function saveFolhaLanc(token, comp, id, d) {
  const me = guard_(token);
  if (!compOk_(comp)) return { ok: false, errors: ['Mês inválido.'] };
  return withLock_(function () {
    const m = folhaAberta_(comp); const l = m.lanc[id] = m.lanc[id] || {};
    const errors = [];
    if ('faltas' in d) { const v = Number(String(d.faltas).replace(',', '.')) || 0; if (v < 0 || v > 30) errors.push('Faltas: de 0 a 30 dias.'); else l.faltas = v; }
    if ('dsr' in d) { const v = Number(String(d.dsr).replace(',', '.')) || 0; if (v < 0 || v > 10) errors.push('DSR perdido: de 0 a 10 dias.'); else l.dsr = v; }
    if ('meta' in d) { const v = centsIn_(d.meta); if (v === null) delete m.metas[id]; else if (isNaN(v) || v < 0) errors.push('Meta inválida.'); else m.metas[id] = v; }
    ['inss', 'irrf'].forEach(function (k) { if (k in d) { const v = centsIn_(d[k]); if (v === null) delete l[k]; else if (isNaN(v) || v < 0) errors.push(k.toUpperCase() + ' inválido.'); else l[k] = v; } });
    if (errors.length) return { ok: false, errors: errors };
    folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — ajuste', compLabel_(comp) + ' • ' + id + ' • ' + Object.keys(d).join(', '));
    return { ok: true };
  });
}
/** Adiantamento, bônus (+) ou outro desconto (−), sempre com motivo. */
function addFolhaItem(token, comp, id, tipo, d) {
  const me = guard_(token);
  const valor = centsIn_(d && d.valor); const motivo = str_(d && d.motivo).slice(0, 80); const data = str_(d && d.data);
  const errors = [];
  if (!compOk_(comp)) errors.push('Mês inválido.');
  if (['adiant', '+', '-'].indexOf(tipo) < 0) errors.push('Tipo inválido.');
  if (valor === null || isNaN(valor) || valor <= 0) errors.push('Informe o valor.');
  if (!motivo) errors.push('Informe o motivo.');
  if (data && !dataOk_(data)) errors.push('Data inválida.');
  if (errors.length) return { ok: false, errors: errors };
  return withLock_(function () {
    const m = folhaAberta_(comp); const l = m.lanc[id] = m.lanc[id] || {};
    const item = { id: Utilities.getUuid().slice(0, 8), valor: valor, motivo: motivo, data: data || fmt_(new Date(), 'yyyy-MM-dd'), por: me.nome, em: Date.now() };
    if (tipo === 'adiant') (l.adiant = l.adiant || []).push(item); else { item.tipo = tipo; (l.extras = l.extras || []).push(item); }
    folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — ' + (tipo === 'adiant' ? 'adiantamento' : tipo === '+' ? 'bônus' : 'desconto'), compLabel_(comp) + ' • ' + id + ' • ' + money_(valor) + ' • ' + motivo);
    return { ok: true };
  });
}
function delFolhaItem(token, comp, id, itemId) {
  const me = guard_(token);
  return withLock_(function () {
    const m = folhaAberta_(comp); const l = m.lanc[id] || {};
    const f = function (a) { return (a || []).filter(function (x) { return x.id !== itemId; }); };
    const antes = (l.adiant || []).length + (l.extras || []).length;
    l.adiant = f(l.adiant); l.extras = f(l.extras);
    if ((l.adiant.length + l.extras.length) === antes) return { ok: false, errors: ['Lançamento não encontrado.'] };
    m.lanc[id] = l; folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — lançamento removido', compLabel_(comp) + ' • ' + id);
    return { ok: true };
  });
}
/** Fecha o mês: congela os números (as vendas que mudarem depois não alteram o que foi fechado). */
function fecharFolha(token, comp) {
  const me = guard_(token);
  if (!compOk_(comp)) return { ok: false, errors: ['Mês inválido.'] };
  const F = getFolha(token, comp);
  if (F.erros.length) return { ok: false, errors: ['Não consegui ler todas as lojas: ' + F.erros.join(' • ')] };
  if (F.fechado) return { ok: false, errors: ['Este mês já está fechado.'] };
  if (!F.linhas.length) return { ok: false, errors: ['Nenhum funcionário no mês. Cadastre a equipe primeiro.'] };
  return withLock_(function () {
    const m = folhaMes_(comp); if (m.fechado) return { ok: false, errors: ['Este mês já está fechado.'] };
    const snap = F.linhas.map(function (l) {
      const o = Object.assign({}, l); delete o.pago;
      // o detalhe das vendas fica numa chave própria por pessoa (limite de tamanho das Propriedades)
      let det = o.porLoja.map(function (p) { return p.linhas; });
      while (JSON.stringify(det).length > 8700) { const big = det.reduce(function (a, x, i) { return x.length > det[a].length ? i : a; }, 0); det[big] = det[big].slice(0, Math.floor(det[big].length * 0.8)); }
      pput_('WILMA_FOLHA_' + comp + '_V_' + o.id, det);
      o.porLoja = o.porLoja.map(function (p) { const q = Object.assign({}, p); q.linhas = []; return q; });
      return o;
    });
    m.fechado = { em: Date.now(), por: me.nome, snap: snap };
    folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — mês fechado', compLabel_(comp) + ' • total ' + money_(F.tot.aPagar));
    return { ok: true };
  });
}
function reabrirFolha(token, comp) {
  const me = guard_(token, true);
  return withLock_(function () {
    const m = folhaMes_(comp); if (!m.fechado) return { ok: false, errors: ['O mês não está fechado.'] };
    if (Object.keys(m.pago).length) return { ok: false, errors: ['Já há pagamento marcado neste mês. Desfaça os pagamentos antes de reabrir.'] };
    (m.fechado.snap || []).forEach(function (l) { props_().deleteProperty('WILMA_FOLHA_' + comp + '_V_' + l.id); });
    delete m.fechado; folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — mês reaberto', compLabel_(comp));
    return { ok: true };
  });
}
function marcarPago(token, comp, id, d) {
  const me = guard_(token);
  return withLock_(function () {
    const m = folhaMes_(comp); if (!m.fechado) return { ok: false, errors: ['Feche o mês antes de marcar o pagamento (para os valores não mudarem depois).'] };
    if (d && d.desfazer) { delete m.pago[id]; folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — pagamento desfeito', compLabel_(comp) + ' • ' + id); return { ok: true }; }
    const data = str_(d && d.data); if (!dataOk_(data)) return { ok: false, errors: ['Informe a data do pagamento.'] };
    m.pago[id] = { data: data, forma: str_(d.forma).slice(0, 30) || 'Pix', por: me.nome, em: Date.now() };
    folhaMesPut_(comp, m); __me = me; hist_('Pagamento da equipe — pago', compLabel_(comp) + ' • ' + id);
    return { ok: true };
  });
}
const FICHA_CAMPOS = ['nomeCompleto', 'cpf', 'nascimento', 'rg', 'pis', 'telefone', 'email', 'endereco', 'pixTipo', 'pix', 'banco', 'agencia', 'conta', 'emergNome', 'emergTel', 'obs'];
function ficha_(id) { return pget_('WILMA_FICHA_' + id, null) || {}; }
function cpfDig_(v) { return str_(v).replace(/\D/g, ''); }
function cpfOk_(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = function (n) { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
function cpfFmt_(c) { return c.length === 11 ? c.slice(0, 3) + '.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-' + c.slice(9) : c; }
function fichaResumo_(id) {
  const f = ficha_(id); const c = cpfDig_(f.cpf);
  const falta = []; if (!f.nomeCompleto) falta.push('nome completo'); if (!c) falta.push('CPF'); if (!f.nascimento) falta.push('nascimento'); if (!f.pix) falta.push('chave Pix');
  return { nomeCompleto: f.nomeCompleto || '', cpfMask: c.length === 11 ? '***.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-**' : '', nascimento: f.nascimento || '', pixTipo: f.pixTipo || '', pix: f.pix || '', banco: f.banco || '', telefone: f.telefone || '', falta: falta };
}
function getFicha(token, id) {
  guard_(token);
  const e = equipe_().find(function (x) { return x.id === id; }); if (!e) return { ok: false, errors: ['Colaborador não encontrado.'] };
  const f = ficha_(id); const o = { ok: true, id: id, nome: e.nome, cargo: e.cargo || '', loja: e.loja || '', admissao: e.admissao || '', desligamento: e.desligamento || '' };
  FICHA_CAMPOS.forEach(function (k) { o[k] = f[k] || ''; }); if (o.cpf) o.cpf = cpfFmt_(cpfDig_(o.cpf));
  o.atualizadoEm = f.em || 0; o.atualizadoPor = f.por || '';
  return o;
}
function saveFicha(token, id, d) {
  const me = guard_(token);
  const errors = [];
  const L = equipe_(); const i = L.findIndex(function (x) { return x.id === id; });
  if (i < 0) return { ok: false, errors: ['Colaborador não encontrado.'] };
  const f = {}; FICHA_CAMPOS.forEach(function (k) { f[k] = str_(d && d[k]).slice(0, k === 'endereco' || k === 'obs' ? 200 : 80); });
  const c = cpfDig_(f.cpf); if (c && !cpfOk_(c)) errors.push('CPF inválido: confira os números.'); f.cpf = c;
  if (f.nascimento && !dataOk_(f.nascimento)) errors.push('Data de nascimento inválida.');
  if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) errors.push('E-mail inválido.');
  if (f.pix && f.pixTipo === 'CPF' && !cpfOk_(cpfDig_(f.pix))) errors.push('A chave Pix do tipo CPF não é um CPF válido.');
  const adm = str_(d && d.admissao); if (adm && !dataOk_(adm)) errors.push('Data de admissão inválida.');
  if (errors.length) return { ok: false, errors: errors };
  return withLock_(function () {
    f.em = Date.now(); f.por = me.nome;
    pput_('WILMA_FICHA_' + id, f);
    const L2 = equipe_(); const j = L2.findIndex(function (x) { return x.id === id; });
    if (j >= 0) { L2[j].admissao = adm; if (str_(d.cargo)) L2[j].cargo = str_(d.cargo).slice(0, 30); pput_('WILMA_EQUIPE', L2); }
    __me = me; hist_('Ficha cadastral atualizada', L2[j] ? L2[j].nome : id);
    return { ok: true };
  });
}

/* ===== BRV360 • comissão (RV) por loja, pela regra do PDV de cada loja — aprovada pelo proprietário em 25/12/2026 =====
   Substitui funções de mesmo nome do Wilma na geração do motor (tools/montar_motor.py).
   Em cada loja onde a pessoa vende:
     1) O FATURAMENTO TOTAL DA LOJA no mês só DESTRAVA A FAIXA: ele é comparado com as faixas em R$
        da regra de comissão cadastrada no PDV da loja (aba ComissaoRegras, regra vigente da pessoa).
     2) O % da faixa destravada incide só sobre a BASE ELEGÍVEL DA PESSOA naquela loja: o que ela
        vendeu e já foi recebido (parte paga na hora + fiado quando é pago), menos trocas e
        devoluções do mês. Fiado ainda a receber nunca entra.
   Modelo FAIXA_ATINGIDA: % da faixa. Outros modelos (progressivo): taxa efetiva da loja na tabela.
   Faturamento da loja = mesma regra das vendas, somando todas as vendas da loja no mês.
   Vale a partir de REGRA_LOJA_DESDE; meses anteriores seguem o cálculo original do Wilma. */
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
function regraPdv_(code, sid, comp) {
  const L = lojas_().find(function (x) { return x.code === code; }); if (!L) return null;
  useStore_(L); const E = comData_();
  return ruleFor_(E, sid, comp);
}
function faixaLoja_(R, fat) { // faixa destravada pelo faturamento da loja
  if (!R || !R.faixas || !R.faixas.length) return null;
  const k = commCalc_(R, fat);
  const taxa = R.modelo === 'FAIXA_ATINGIDA' ? k.pct / 100 : (fat > 0 ? k.com / fat : 0);
  return { idx: k.faixa, pct: Math.round(taxa * 10000) / 100, taxa: taxa, txt: k.faixaTxt, proxima: k.proxima, maxima: k.maxima };
}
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
  const porLoja = []; let base = 0, comissao = 0;
  Object.keys(bases).forEach(function (code) {
    const sid = (emp.vend || {})[code]; if (!sid) return;
    const fat = fatLoja_(bases[code]);
    const b = bases[code].by[sid] || { vendas: 0, pecas: 0, vendido: 0, fiadoRecebido: 0, devolucoes: 0, base: 0, linhas: [] };
    const bl = Math.max(0, b.base);
    const R = regraPdv_(code, sid, comp);
    const fx = faixaLoja_(R, fat);
    const pct = emp.comissiona && fx ? fx.pct : 0;
    const com = emp.comissiona && fx ? Math.round(bl * fx.taxa) : 0;
    porLoja.push({ loja: code, id: sid, vendas: b.vendas, pecas: b.pecas || 0, vendido: b.vendido, fiadoRecebido: b.fiadoRecebido, devolucoes: b.devolucoes, base: b.base,
      fatLoja: fat, regra: R ? { id: R.id, nome: R.nome, modelo: R.modelo, faixas: R.faixas } : null, faixa: fx ? fx.idx : -1, faixaTxt: fx ? fx.txt : 'Sem regra de comissão no PDV',
      pct: pct, comissao: com, proxFaixa: fx && fx.proxima ? { de: fx.proxima.de, pct: fx.proxima.pct, falta: fx.proxima.falta } : null, maxima: fx ? fx.maxima : false,
      linhas: b.linhas.map(function (l) { return [l.t, l.no, l.tipo, l.valor, l.cliente]; }) });
    base += bl; comissao += com;
  });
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
    porLoja: porLoja, base: base, meta: 0, ating: 0, pctCom: pctCom, comissiona: !!emp.comissiona, comissao: comissao, proxFaixa: null, regraPorLoja: true, regraPdv: true,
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

  /* ---------- interface do motor ---------- */
  return {
    carregar(dados, props, usuario) { DADOS = dados || {}; PROPS = {}; SUJOS = {}; NOME_USUARIO = usuario || 'BRV360'; Object.keys(props || {}).forEach(k => { PROPS[k] = typeof props[k] === 'string' ? props[k] : JSON.stringify(props[k]); }); __ss = null; __store = null; __tc = {}; __cfg = null; },
    painel(code, comp, agora) { return storePanel_(loja_(code), comp, agora || Date.now()); },
    equipe(comp) { return getFolha(null, comp); },
    ficha(id) { return getFicha(null, id); },
    // faturamento (regra das lojas) entre dois instantes
    receita(code, s, e) { useStore_(loja_(code)); return kpis_(impAdjust_(data_()), s, e).receita; },
    // ações da tela de equipe (mesmas funções do Wilma); devolvem o que mudou para gravar no BRV360
    acao(nome, args) {
      const f = { saveFolhaLanc, addFolhaItem, delFolhaItem, fecharFolha, reabrirFolha, marcarPago, saveEquipe, saveFolhaRegras, saveFolhaMetas, saveFicha }[nome];
      if (!f) throw new Error('Ação desconhecida: ' + nome);
      SUJOS = {}; const r = f.apply(null, [null].concat(args || []));
      const mud = {}; Object.keys(SUJOS).forEach(k => { mud[k] = k in PROPS ? JSON.parse(PROPS[k]) : null; }); SUJOS = {};
      return { resultado: r, alteradas: mud };
    },
    fn: { kpis_, monthRange_, compOf_, compLabel_, compPrev_, compNext_, feriados_, inss_, irrf_ }
  };
})();
