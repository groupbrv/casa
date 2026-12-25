/* BRV360 • Fase 2: Patrimônio e reserva.
   Patrimônio líquido = ativos − passivos (valores × % de propriedade).
   Meses de segurança = reserva ÷ média mensal das despesas pagas nos últimos 3 meses completos.
   O estoque das lojas entra automaticamente (valor a custo calculado a partir do PDV). */

const PAT = {
  CAT: { imovel: 'Imóvel', veiculo: 'Veículo', investimento: 'Investimento', conta: 'Conta / dinheiro', equipamento: 'Equipamento', participacao: 'Participação em empresa', recebivel: 'A receber', outro_ativo: 'Outro bem',
    emprestimo: 'Empréstimo', financiamento: 'Financiamento', cartao: 'Cartão de crédito', outra_divida: 'Outra dívida' },
  ATIVOS: ['imovel', 'veiculo', 'investimento', 'conta', 'equipamento', 'participacao', 'recebivel', 'outro_ativo'],
  PASSIVOS: ['emprestimo', 'financiamento', 'cartao', 'outra_divida'],
  LIQ: { imediata: 'Imediata', curto: 'Curto prazo', longo: 'Longo prazo' },
  val: i => r2(+i.valor * (+i.percentual || 100) / 100),
  itens: () => (S.esp === 'todos' ? (S.A.pat || []) : (S.A.pat || []).filter(i => i.espaco_id === S.esp)),
  hist: () => (S.esp === 'todos' ? (S.A.patH || []) : (S.A.patH || []).filter(h => h.espaco_id === S.esp)),
  // estoque das lojas (automático, do PDV), em reais
  estoque() {
    if (typeof VD === 'undefined' || !VD.ok) return [];
    const lojas = S.esp === 'todos' ? LOJAS_PDV : [lojaDoEsp(S.esp)].filter(Boolean);
    return lojas.filter(c => VD.temDados[c]).map(c => { const r = vdPainel(c, mesKey(S.hoje)); return r.p ? { loja: c, valor: r2(r.p.estoque.valorCusto / 100) } : null; }).filter(Boolean);
  },
  // média mensal das despesas pagas nos 3 últimos meses completos (área atual ou todas)
  despesaMedia() {
    const ini = addMes(mesKey(S.hoje), -3), fim = addMes(mesKey(S.hoje), -1);
    const ls = (S.esp === 'todos' ? S.A.lanc : S.lanc).filter(l => ehPaga(l) && l.pagamento && mesKey(l.pagamento) >= ini && mesKey(l.pagamento) <= fim);
    const meses = uniq(ls.map(l => mesKey(l.pagamento))).length;
    return meses >= 2 ? { valor: r2(soma(ls, valorEfetivo) / 3), meses } : null;
  }
};

PAGES.patrimonio = {
  html() {
    const geral = S.esp === 'todos';
    const head = pageHead('Patrimônio e reserva' + (geral ? '' : ' · ' + espNome(S.esp)), geral ? 'Todas as áreas somadas' : 'Bens, dívidas e reserva financeira', !geral && podeEditar() ? '<button class="btn pri" data-a="patNovo">' + ic('mais') + 'Novo bem ou dívida</button>' : '');
    if (S.patErro) return head + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>O patrimônio ainda não foi ativado no banco de dados.</div></div>';
    const itens = PAT.itens();
    const est = PAT.estoque();
    const A = itens.filter(i => i.tipo === 'ativo'), P = itens.filter(i => i.tipo === 'passivo');
    const totEst = soma(est, e => e.valor);
    const ta = r2(soma(A, PAT.val) + totEst), tp = r2(soma(P, PAT.val)), pl = r2(ta - tp);
    const reserva = r2(soma(A.filter(i => i.reserva), PAT.val));
    const dm = PAT.despesaMedia();
    const meses = dm && dm.valor > 0 ? reserva / dm.valor : null;
    // evolução: fotografias mensais
    const H = PAT.hist(); const porItem = {}; (S.A.pat || []).forEach(i => { porItem[i.id] = i; });
    const comps = uniq(H.map(h => h.competencia.slice(0, 7))).sort().slice(-12);
    const serie = comps.map(c => { let a = 0, p = 0; H.filter(h => h.competencia.slice(0, 7) === c).forEach(h => { const it = porItem[h.item_id]; if (!it) return; if (it.tipo === 'ativo') a += +h.valor; else p += +h.valor; }); return { c, pl: r2(a - p) }; });
    const ultima = serie.filter(x => x.c < mesKey(S.hoje)).slice(-1)[0] || null;
    const linha = (i) => '<tr' + (!geral && podeEditar() ? ' data-a="patEditar" data-id="' + i.id + '"' : '') + '><td class="desc"><b>' + esc(i.nome) + '</b><small>' + esc(PAT.CAT[i.categoria] || '') + (geral ? ' · ' + esc(espNome(i.espaco_id)) : '') + (+i.percentual < 100 ? ' · ' + String(+i.percentual).replace('.', ',') + '% seu' : '') + (i.reserva ? ' · <b style="color:var(--good)">reserva</b>' : '') + '</small></td>' +
      '<td>' + esc(PAT.LIQ[i.liquidez] || '—') + '</td><td>' + (i.data_avaliacao ? ddmmaa(i.data_avaliacao) + (i.fonte_avaliacao ? ' · ' + esc(i.fonte_avaliacao) : '') : '<span class="muted">sem data</span>') + '</td><td class="r num">' + brl(PAT.val(i)) + '</td></tr>';
    const tabela = (titulo, lista, extra) => '<div class="card c6"><h3>' + titulo + '<span class="r">' + brl0(soma(lista, PAT.val) + (extra ? soma(extra, e => e.valor) : 0)) + '</span></h3><div class="tbl-wrap" style="box-shadow:none"><table class="tbl' + (geral || !podeEditar() ? ' static' : '') + '"><thead><tr><th>Item</th><th>Liquidez</th><th>Avaliação</th><th class="r">Valor</th></tr></thead><tbody>' +
      (extra || []).map(e => '<tr class="auto"><td class="desc"><b>Estoque a custo · ' + (e.loja === 'bravus' ? 'Bravus' : 'Bravinhos') + '</b><small>automático, do PDV</small></td><td>Curto prazo</td><td>hoje</td><td class="r num">' + brl(e.valor) + '</td></tr>').join('') +
      (lista.length ? lista.map(linha).join('') : (extra && extra.length ? '' : '<tr><td colspan="4" class="muted">Nenhum item cadastrado.</td></tr>')) + '</tbody></table></div></div>';
    return head +
      '<div class="kpis">' +
      kp(pl >= 0 ? 'good' : 'crit', '<i style="background:var(--good)"></i>Patrimônio líquido', brl0(pl), ultima ? (pl - ultima.pl >= 0 ? '▲ ' : '▼ ') + brl0(Math.abs(pl - ultima.pl)) + ' vs. ' + mesCurto(ultima.c) : 'ativos − dívidas', 'Patrimônio líquido = ativos − passivos. Bens com participação parcial entram pelo seu percentual.') +
      kp('', 'Ativos', brl0(ta), A.length + ' bem(ns)' + (totEst ? ' + estoque' : '')) +
      kp(tp ? 'warn' : '', 'Dívidas', brl0(tp), P.length + ' dívida(s) · ' + (ta ? pctTx(tp / ta, 0) + ' dos ativos' : '—')) +
      kp(meses == null ? '' : meses >= 6 ? 'good' : meses >= 3 ? 'warn' : 'crit', 'Reserva financeira', brl0(reserva), meses == null ? (dm ? '' : 'Dados insuficientes para meses de segurança') : (meses.toFixed(1).replace('.', ',') + ' mês(es) de segurança'), 'Meses de segurança = reserva ÷ média mensal das despesas pagas nos últimos 3 meses completos' + (dm ? ' (' + brl0(dm.valor) + '/mês)' : '') + '. Marque como reserva os itens de liquidez imediata guardados para emergências.') +
      '</div><div class="cards">' + tabela('Bens (ativos)', A, est) + tabela('Dívidas (passivos)', P) +
      '<div class="card c12"><h3>Evolução do patrimônio líquido<span class="r">' + (serie.length ? 'fotografias mensais' : 'sem histórico ainda') + '</span></h3>' +
      (serie.length ? colunas(serie.map(x => ({ rot: MES3[+x.c.slice(5) - 1], tip: mesTitulo(x.c), on: x.c === mesKey(S.hoje), vals: [Math.max(0, x.pl)] })), [{ k: 'a', nome: 'Patrimônio líquido' }]) : '<div class="empty" style="padding:16px">Registre a fotografia do mês para começar a acompanhar a evolução.</div>') +
      (!geral && podeEditar() && itens.length ? '<div style="margin-top:10px"><button class="btn sm" data-a="patFoto">Registrar fotografia de ' + mesLabel(mesKey(S.hoje)) + '</button> <span class="muted" style="font-size:12.5px">Guarda os valores atuais como o patrimônio deste mês.</span></div>' : '') + '</div>' +
      '<p class="muted c12" style="font-size:12.5px;grid-column:1/-1">Dívidas que já aparecem em Contas a pagar (parcelas) devem entrar aqui pelo saldo devedor total, não parcela por parcela, para não contar duas vezes.</p></div>';
  },
  mount() { if (typeof vdCarregar === 'function' && !VD.ok && !VD.carregando && !VD.erro && S.esp !== null) vdCarregar().then(() => { if (rota().pg === 'patrimonio') render(); }); }
};

function patForm(i) {
  const novo = !i; i = i || { tipo: 'ativo', categoria: 'conta', percentual: 100, reserva: false, liquidez: 'imediata', data_avaliacao: S.hoje };
  const opt = (lst, sel) => lst.map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(PAT.CAT[k]) + '</option>').join('');
  abrirModal(novo ? 'Novo bem ou dívida' : 'Editar · ' + esc(i.nome), '<form id="fPat"><div class="field"><label>Tipo</label>' + seg('patT', [['ativo', 'Bem (ativo)'], ['passivo', 'Dívida (passivo)']], i.tipo) + '</div>' +
    '<div class="grid2"><div class="field"><label>Categoria</label><select class="inp" id="patC">' + opt(i.tipo === 'ativo' ? PAT.ATIVOS : PAT.PASSIVOS, i.categoria) + '</select></div><div class="field"><label>Nome *</label><input class="inp" id="patN" maxlength="120" required value="' + esc(i.nome || '') + '"></div></div>' +
    '<div class="grid2"><div class="field"><label>Valor atual (R$) *</label><input class="inp num" id="patV" inputmode="decimal" required value="' + valorInput(i.valor) + '"></div><div class="field"><label>% que é seu</label><input class="inp num" id="patP" inputmode="decimal" value="' + String(+i.percentual).replace('.', ',') + '"></div></div>' +
    '<div class="grid2"><div class="field"><label>Liquidez</label><select class="inp" id="patL"><option value="">—</option>' + Object.entries(PAT.LIQ).map(([k, v]) => '<option value="' + k + '"' + (k === i.liquidez ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div><div class="field"><label>Data da avaliação</label><input class="inp" id="patD" type="date" value="' + esc(i.data_avaliacao || '') + '"></div></div>' +
    '<div class="field"><label>Fonte da avaliação</label><input class="inp" id="patF" maxlength="120" placeholder="Ex.: extrato do banco, tabela FIPE, avaliação de corretor" value="' + esc(i.fonte_avaliacao || '') + '"></div>' +
    '<label class="chip" id="patRw" style="margin-bottom:10px' + (i.tipo === 'ativo' ? '' : ';display:none') + '"><input type="checkbox" class="mck" id="patR"' + (i.reserva ? ' checked' : '') + '> Conta como reserva financeira (emergência)</label>' +
    '<div class="field"><label>Observações</label><textarea class="inp" id="patO" maxlength="500">' + esc(i.observacoes || '') + '</textarea></div><div class="err" id="patErr"></div>' +
    '<div class="mf">' + (!novo ? '<button type="button" class="btn danger" id="patX">Excluir</button><span class="grow"></span>' : '') + '<button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="patS">Salvar</button></div></form>', {
    classe: 'sm', onMount: el => {
      ligarSegs(el);
      $('#patT', el).addEventListener('click', () => { const t = segVal('patT'); $('#patC').innerHTML = opt(t === 'ativo' ? PAT.ATIVOS : PAT.PASSIVOS); $('#patRw').style.display = t === 'ativo' ? '' : 'none'; if (t !== 'ativo') $('#patR').checked = false; });
      $('#fPat', el).onsubmit = async e => {
        e.preventDefault();
        const row = { tipo: segVal('patT'), categoria: $('#patC').value, nome: $('#patN').value.trim(), valor: parseValor($('#patV').value), percentual: parseValor($('#patP').value) || 100,
          liquidez: $('#patL').value || null, data_avaliacao: $('#patD').value || null, fonte_avaliacao: $('#patF').value.trim() || null, reserva: segVal('patT') === 'ativo' && $('#patR').checked, observacoes: $('#patO').value.trim() || null };
        if (row.valor < 0) return $('#patErr').textContent = 'O valor não pode ser negativo.';
        if (row.percentual <= 0 || row.percentual > 100) return $('#patErr').textContent = 'O percentual deve ser de 0 a 100.';
        try { await act(() => novo ? DB.insert('patrimonio_itens', Object.assign({ espaco_id: S.esp }, row)) : DB.update('patrimonio_itens', i.id, row), 'Salvo.', $('#patS')); fecharModal(); } catch (err) { $('#patErr').textContent = err.message; }
      };
      const x = $('#patX', el); if (x) x.onclick = async () => { if (await confirmar('Excluir item?', '<b>' + esc(i.nome) + '</b> vai para a lixeira e deixa de contar no patrimônio.', 'Excluir')) act(() => DB.update('patrimonio_itens', i.id, { excluido_em: new Date().toISOString() }), 'Item excluído.'); };
    }
  });
}
Object.assign(ACTIONS, {
  patNovo: () => { if (S.esp !== 'todos') patForm(null); },
  patEditar: el => { const i = (S.A.pat || []).find(x => x.id === el.dataset.id); if (i && podeEditar() && S.esp !== 'todos') patForm(i); },
  patFoto: async () => {
    const comp = mesKey(S.hoje) + '-01'; const itens = PAT.itens();
    if (!await confirmar('Registrar a fotografia de ' + mesLabel(comp.slice(0, 7)) + '?', 'Os valores atuais de ' + itens.length + ' item(ns) ficam guardados como o patrimônio deste mês (se já houver, são atualizados).', 'Registrar', false)) return;
    await act(async () => { const { error } = await S.sb.from('patrimonio_historico').upsert(itens.map(i => ({ item_id: i.id, espaco_id: i.espaco_id, competencia: comp, valor: PAT.val(i), registrado_em: new Date().toISOString() }))); if (error) throw traduz(error); }, 'Fotografia registrada.');
  }
});
