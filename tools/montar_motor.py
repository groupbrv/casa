"""Gera js/motor.js a partir do código do painel Wilma (Apps Script).

O motor reaproveita as regras de cálculo do Wilma sem reescrever: o código original
roda dentro de uma função isolada, com adaptadores no lugar dos serviços do Google
(planilhas = espelho pdv_linhas do BRV360; propriedades = parâmetros do BRV360).
Ficam de fora as partes de login, tela e gravação do Wilma.

Uso: python3 tools/montar_motor.py caminho/para/Codigo.gs
"""
import re, sys, hashlib

src = open(sys.argv[1], encoding='utf-8').read()
# Partes do Wilma que o BRV360 não usa (login próprio, tela, gravação de configurações)
FORA = {
    'doGet', 'dono_', 'me_', 'wusers_', 'hashPin_', 'cache_', 'guard_', 'pinOk_', 'userOk_', 'getLoginInfo', 'setupAdmin',
    'login', 'logout', 'saveUser', 'getBoot', 'getStore', 'cacheGet_', 'cachePut_', 'clearCache_', 'withLock_', 'hist_',
    'getSettings', 'saveStore', 'checkSheet_', 'testStores', 'saveCost', 'endCost', 'deleteCost', 'saveParams',
    'DONO_PADRAO', 'SESSAO_SEG',
}
# Funções do Wilma substituídas por regras do BRV360 aprovadas pelo proprietário (tools/motor_brv360.js)
import os
PATCH = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'motor_brv360.js'), encoding='utf-8').read()
SUBST = set(re.findall(r'^function\s+([A-Za-z0-9_$]+)', PATCH, re.M))
FORA = FORA | (SUBST - {'calcEmp_'})
# o cálculo original fica disponível como calcEmpWilma_ para os meses antes da regra por loja
src = re.sub(r'^function calcEmp_\(', 'function calcEmpWilma_(', src, flags=re.M)
linhas = src.split('\n')
blocos, atual = [], []
for ln in linhas:
    if re.match(r'^(function |const |let |var |/\*\*|/\* =)', ln) and atual:
        blocos.append(atual); atual = []
    atual.append(ln)
if atual: blocos.append(atual)
mantidos, removidos = [], []
for b in blocos:
    m = re.match(r'^(?:function\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))', b[0])
    nome = (m.group(1) or m.group(2)) if m else None
    if nome in FORA:
        removidos.append(nome)
        # comentários de documentação logo antes de um bloco removido ficam (inofensivos)
        continue
    mantidos.append('\n'.join(b))
corpo = '\n'.join(mantidos) + '\n' + PATCH
# Nenhuma gravação nas propriedades a partir do motor (somente leitura)
assert 'pereiraneto92' not in corpo, 'e-mail do proprietário não deve ir para o motor'
versao = re.search(r"const VERSAO = '([^']+)'", src).group(1)
digest = hashlib.sha256(src.encode()).hexdigest()[:12]

SHIM = r"""/* BRV360 • Motor de cálculo — GERADO por tools/montar_motor.py. Não edite à mão.
   Origem: painel Wilma v%(versao)s (código %(digest)s). Regras de vendas, metas, projeção,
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
%(corpo)s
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
"""
out = SHIM % {'versao': versao, 'digest': digest, 'corpo': corpo}
open('js/motor.js', 'w', encoding='utf-8').write(out)
print('motor gerado:', len(out), 'bytes; removidos:', ', '.join(sorted(set(removidos))))
