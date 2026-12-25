/**
 * BRV360 Sincronização — copia as vendas dos PDVs (Bravus e Bravinhos) para o BRV360.
 *
 * - Só LÊ as planilhas dos PDVs (serviço avançado "Sheets", permissão somente leitura). Nada muda nelas.
 * - Não envia dados pessoais de clientes nem PINs.
 * - Roda sozinha a cada 10 minutos depois de ativada.
 *
 * Para ativar (uma vez):
 *   1. No BRV360, em Comercial › Vendas e resultado, clique em "Abrir registro da sincronização" (vale 15 minutos).
 *   2. Aqui, escolha a função "ativar" e clique em Executar. Autorize o acesso pedido pelo Google.
 *   3. Pronto: a primeira cópia é feita na hora e as próximas a cada 10 minutos.
 */

const SUPABASE_URL = 'https://ziybzabiflmnmqqlfugp.supabase.co';
// Chave pública (anon) do BRV360 — a mesma do site; a proteção é feita no banco.
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InppeWJ6YWJpZmxtbm1xcWxmdWdwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDMwODgsImV4cCI6MjExMTIxOTA4OH0.6SNyCSdq4AwrUnz4ciXlFysnBPha1CotOGKLH8hIYmA';
const TZ = 'America/Fortaleza';
const LOJAS = {
  bravus: '1rgzuCjhl9MAW5fE2e_My5ee811HO9dpA3KsIhzc0i5w',
  bravinhos: '1OJaTXJ7rorQUj0is4bY02jRavuC5vppHDBO-gydAJec'
};
// Colunas enviadas por aba. Lista = só essas colunas; {exceto} = todas menos essas.
// Dados de clientes, PIN e salários nunca são enviados.
const ABAS = {
  Vendas: ['Nº Venda', 'Data/Hora', 'Vendedor', 'Observações', 'Qtd Peças', 'Subtotal (R$)', 'Desconto (R$)', 'Desconto %', 'Motivo Desconto',
    'Autorizado Por', 'Total (R$)', 'Recebido (R$)', 'Pendente (R$)', 'Situação Pagamento', 'Status', 'Formas Pagamento', 'CMV (R$)',
    'Cancelado Em', 'Cancelado Por', 'Motivo Cancelamento', 'Chave Requisição', 'Canal da Venda', 'Como Conheceu', 'Bairro',
    'Cashback Usado (R$)', 'Cashback Gerado (R$)', 'Valor Pago (R$)', 'Tipo Desconto', 'Desconto Informado', 'Acréscimo (R$)',
    'ID Vendedor Responsável', 'Vendedor Responsável'],
  ItensVenda: ['Nº Venda', 'Data/Hora', 'ID/SKU', 'Produto', 'Categoria', 'Marca/Fornecedor', 'Cor', 'Tamanho', 'Qtd', 'Preço Unit (R$)',
    'Subtotal (R$)', 'Desconto Rateado (R$)', 'Total Líquido (R$)', 'Custo Unit (R$)', 'Custo Total (R$)', 'Vendedor', 'Preço Tabela (R$)', 'Acréscimo (R$)'],
  Pagamentos: ['Nº Venda', 'Data/Hora', 'Forma', 'Valor (R$)', 'Parcelas', 'Situação', 'Recebido Em', 'Observações', 'Responsável'],
  Devolucoes: ['ID Devolução', 'Data/Hora', 'Nº Venda Origem', 'Tipo', 'ID/SKU', 'Produto', 'Qtd', 'Valor Unit (R$)', 'Valor Total (R$)',
    'Custo Total (R$)', 'Reembolso', 'Motivo', 'Responsável', 'Autorizado Por', 'Cashback Devolvido (R$)'],
  Usuarios: ['Usuário', 'Nome', 'Perfil', 'Ativo', 'Desconto Máx %', 'Meta Mensal (R$)', 'Comissionável', 'Equipe'],
  Config: ['Chave', 'Valor'],
  // Abas sem dados pessoais: vão todas as colunas, menos as listadas em "exceto"
  Produtos: { exceto: [] },
  Movimentos: { exceto: [] },
  Condicionais: { exceto: ['Cliente', 'Telefone/WhatsApp', 'Telefone', 'Endereço', 'E-mail', 'CPF', 'Complemento/Referência'] },
  CondicionalItens: { exceto: [] },
  ComissaoRegras: { exceto: [] },
  ComissaoCompetencias: { exceto: [] },
  ComissaoApuracao: { exceto: [] },
  ComissaoAjustes: { exceto: [] },
  ComissaoPagamentos: { exceto: [] },
  VendedorCorrecoes: { exceto: [] }
};
// Só estas chaves da aba Config são enviadas
const CONFIG_CHAVES = ['NOME_LOJA', 'META_MENSAL_LOJA', 'DESCONTO_MAX_VENDEDOR_PCT', 'FORMAS_PAGAMENTO', 'CANAIS_VENDA', 'META_PESOS_DIA',
  'META_DIAS_SEM_META', 'META_DIAS_COM_META', 'META_FERIADOS', 'ESTOQUE_MINIMO_PADRAO'];

function ativar() {
  const token = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  rpc_('sync_registrar', { p_token: token });
  PropertiesService.getScriptProperties().setProperty('BRV360_TOKEN', token);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizar').timeBased().everyMinutes(10).create();
  const r = sincronizar();
  Logger.log('Sincronização ativada. Primeira cópia: ' + JSON.stringify(r));
}

function sincronizar() {
  const token = PropertiesService.getScriptProperties().getProperty('BRV360_TOKEN');
  if (!token) throw new Error('Rotina não ativada. Rode a função "ativar".');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return 'ocupado';
  try {
    const resumo = {};
    Object.keys(LOJAS).forEach(function (loja) {
      resumo[loja] = {};
      const valores = lerLoja_(LOJAS[loja]);
      Object.keys(ABAS).forEach(function (aba) {
        if (!valores[aba]) { resumo[loja][aba] = 'aba não encontrada'; return; }
        const linhas = linhas_(valores[aba], ABAS[aba], aba);
        resumo[loja][aba] = rpc_('pdv_sincronizar', { p_token: token, p_loja: loja, p_aba: aba, p_linhas: linhas });
      });
    });
    return resumo;
  } finally { lock.releaseLock(); }
}

// Lê de uma vez todas as abas usadas (Sheets API, somente leitura), como o painel Wilma faz
const DATA_COL = /^(Data|Prazo|Validade|Última)|Data\/Hora| Em$/;
function lerLoja_(id) {
  const meta = Sheets.Spreadsheets.get(id, { fields: 'sheets(properties(title))' });
  const nomes = (meta.sheets || []).map(function (x) { return x.properties.title; });
  const want = Object.keys(ABAS).filter(function (a) { return nomes.indexOf(a) >= 0; });
  const res = Sheets.Spreadsheets.Values.batchGet(id, { ranges: want.map(function (n) { return "'" + n + "'"; }), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
  const out = {};
  (res.valueRanges || []).forEach(function (vr, i) { out[want[i]] = vr.values || []; });
  return out;
}
function serialIso_(v) { // número de série da planilha (hora local de Fortaleza) → texto ISO com fuso
  const d = new Date(Math.round((v - 25569) * 864e5));
  const p = function (n) { return ('0' + n).slice(-2); };
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + '-03:00';
}
function linhas_(v, colunas, aba) {
  if (v.length < 2) return [];
  const head = v[0].map(function (h) { return String(h).trim(); });
  const idx = Array.isArray(colunas)
    ? colunas.map(function (c) { return [c, head.indexOf(c)]; }).filter(function (x) { return x[1] >= 0; })
    : head.map(function (h, i) { return [h, i]; }).filter(function (x) { return x[0] && colunas.exceto.indexOf(x[0]) < 0; });
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i] || [];
    if (!r.some(function (x) { return x !== '' && x !== null && x !== undefined; })) continue;
    const o = {};
    idx.forEach(function (x) {
      let val = r[x[1]];
      if (typeof val === 'number' && val > 0 && DATA_COL.test(x[0])) val = serialIso_(val);
      if (val !== '' && val !== null && val !== undefined) o[x[0]] = val;
    });
    if (aba === 'Config' && CONFIG_CHAVES.indexOf(String(o['Chave'] || '')) < 0) continue;
    out.push(o);
  }
  return out;
}

function rpc_(fn, body) {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body),
    headers: { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + SUPABASE_ANON }
  });
  const code = res.getResponseCode(), txt = res.getContentText();
  if (code >= 300) throw new Error('BRV360 respondeu ' + code + ': ' + txt.slice(0, 300));
  return JSON.parse(txt);
}

function desativar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteProperty('BRV360_TOKEN');
  Logger.log('Sincronização desativada.');
}
