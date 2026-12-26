/* BRV360 • Metas de faturamento — planejamento de 12, 6 e 3 meses e metas mensais.
   As metas começam em branco ("A configurar"). O realizado entra quando as vendas
   dos PDVs estiverem sincronizadas com o BRV360 (Fase 1); até lá, nada é estimado. */

const FAT = {
  NIVEIS: { ano: '12 meses', semestre: '6 meses', trimestre: '3 meses', mes: 'Mês' },
  anoPadrao: () => +addMes(mesKey(S.hoje), 1).slice(0, 4),       // em dezembro já mostra o ano seguinte
  ano: () => S.ui.fat.ano || FAT.anoPadrao(),
  ini: (ano, mes) => ano + '-' + String(mes).padStart(2, '0') + '-01',
  // períodos do ano em ordem hierárquica
  periodos(ano) {
    const out = [{ h: 'ano', ini: FAT.ini(ano, 1), meses: 12, nome: 'Ano ' + ano }];
    [1, 7].forEach((m, i) => out.push({ h: 'semestre', ini: FAT.ini(ano, m), meses: 6, nome: (i + 1) + 'º semestre', pai: FAT.ini(ano, 1) }));
    [1, 4, 7, 10].forEach((m, i) => out.push({ h: 'trimestre', ini: FAT.ini(ano, m), meses: 3, nome: (i + 1) + 'º trimestre', pai: FAT.ini(ano, m <= 6 ? 1 : 7) }));
    for (let m = 1; m <= 12; m++) out.push({ h: 'mes', ini: FAT.ini(ano, m), meses: 1, nome: mesTitulo(ano + '-' + String(m).padStart(2, '0')), pai: FAT.ini(ano, m - ((m - 1) % 3)) });
    return out;
  },
  filho: { ano: 'semestre', semestre: 'trimestre', trimestre: 'mes' },
  // meta de um período (uma área) ou soma das áreas (visão geral, só quando todas as áreas com metas têm o valor)
  meta(h, ini, espId) {
    const lista = (S.A.mf || []).filter(m => m.horizonte === h && m.periodo_inicio === ini && m.valor != null && (espId ? m.espaco_id === espId : true));
    return lista.length ? r2(soma(lista, m => +m.valor)) : null;
  },
  registro: (h, ini, espId) => (S.A.mf || []).find(m => m.horizonte === h && m.periodo_inicio === ini && m.espaco_id === espId),
  // soma das metas do nível de baixo dentro do período (null se nenhuma definida)
  somaFilhos(p, espId, todos) {
    const fh = FAT.filho[p.h]; if (!fh) return null;
    const filhos = todos.filter(x => x.h === fh && x.pai === p.ini);
    const vals = filhos.map(f => FAT.meta(f.h, f.ini, espId)).filter(v => v != null);
    return vals.length ? { valor: r2(soma(vals)), completos: vals.length, total: filhos.length } : null;
  },
  // Realizado: virá da tabela de vendas sincronizada. Enquanto ela não existir, retorna null (nada de número inventado).
  realizado: () => null,
  areasComFaturamento: () => S.espacos.filter(e => e.slug !== 'casa')
};

function fatCelula(p, espId, todos, editavel) {
  const v = FAT.meta(p.h, p.ini, espId);
  const sf = FAT.somaFilhos(p, espId, todos);
  const real = FAT.realizado(p, espId);
  const reg = espId ? FAT.registro(p.h, p.ini, espId) : null;
  let aviso = '';
  if (v != null && sf && sf.completos === sf.total && Math.abs(sf.valor - v) > Math.max(1, v * 0.005))
    aviso = '<div class="fat-aviso">A soma dos ' + (FAT.NIVEIS[FAT.filho[p.h]] === 'Mês' ? 'meses' : 'períodos de ' + FAT.NIVEIS[FAT.filho[p.h]]) + ' é ' + brl0(sf.valor) + ' (' + (sf.valor > v ? 'acima' : 'abaixo') + ' desta meta em ' + brl0(Math.abs(sf.valor - v)) + ').</div>';
  else if (v == null && sf) aviso = '<div class="fat-dica">Soma do nível abaixo: ' + brl0(sf.valor) + (sf.completos < sf.total ? ' (' + sf.completos + ' de ' + sf.total + ' definidos)' : '') + '</div>';
  const porMes = v != null && p.meses > 1 ? '<span class="muted"> · ' + brl0(v / p.meses) + '/mês</span>' : '';
  return '<div class="fat-card' + (p.h === 'ano' ? ' fat-ano' : '') + (editavel ? ' fat-edit" data-a="editarMetaFat" data-h="' + p.h + '" data-ini="' + p.ini + '" role="button" tabindex="0" title="Definir meta' : '') + '">' +
    '<div class="fat-top"><span class="fat-nivel">' + esc(FAT.NIVEIS[p.h]) + '</span><b>' + esc(p.nome) + '</b></div>' +
    '<div class="fat-meta num">' + (v != null ? brl0(v) + porMes : '<span class="fat-vazio">A configurar</span>') + '</div>' +
    '<div class="fat-real">Realizado: ' + (real != null ? '<b class="num">' + brl0(real) + '</b>' + (v ? ' · ' + pct(real, v) + '%' : '') : '<span class="muted">aguardando vendas</span>') + '</div>' +
    (real != null && v ? '<div class="fat-bar"><i style="width:' + Math.min(100, pct(real, v)) + '%"></i></div>' : '') +
    aviso + (reg && reg.observacoes ? '<div class="fat-obs">' + esc(reg.observacoes) + '</div>' : '') +
    (reg && w2hPreenchido(reg.plano) ? '<div class="fat-obs"><b>5W2H</b> ' + w2hPreenchido(reg.plano) + '/7' + (reg.plano.oque ? ' · ' + esc(reg.plano.oque.slice(0, 80)) : '') + (reg.plano.quem ? ' · resp.: ' + esc(reg.plano.quem) : '') + (reg.plano.quando ? ' · ' + esc(reg.plano.quando) : '') + '</div>'
      : editavel ? '<div class="fat-dica">Plano 5W2H: a preencher</div>' : '') + '</div>';
}

PAGES.faturamento = {
  html() {
    const ano = FAT.ano();
    const geral = S.esp === 'todos';
    const esp = geral ? null : espAtual();
    const nav = '<div class="mesnav"><button data-a="fatAno" data-v="-1" aria-label="Ano anterior">‹</button><span>' + ano + '</span><button data-a="fatAno" data-v="1" aria-label="Próximo ano">›</button></div>';
    const head = pageHead('Metas de faturamento' + (esp ? ' · ' + esp.nome : ''), geral ? 'Soma das metas das áreas · planejamento de 12, 6 e 3 meses' : 'Planejamento de 12, 6 e 3 meses e metas mensais');
    if (S.mfErro) return head + '<div class="tbl-wrap"><div class="empty"><b>A configurar</b>As metas de faturamento ainda não foram ativadas no banco de dados. Assim que a atualização do banco for aplicada, esta tela passa a funcionar.</div></div>';
    const painel = typeof metasPainel === 'function' ? metasPainel(ano) : '';
    if (esp && esp.slug === 'casa') return head + '<div class="filters"><span class="lbl">Ano</span>' + nav + '</div>' + painel + '<div class="tbl-wrap"><div class="empty"><b>A Casa não tem faturamento de empresa</b>A renda pessoal aparece no painel acima. Para as metas detalhadas das empresas, escolha Bravus, Bravinhos ou Hub no menu de áreas.</div></div>';
    const todos = FAT.periodos(ano);
    const editavel = !geral && podeEditar();
    const espId = geral ? null : S.esp;
    const sec = (titulo, h, cls) => '<h2 class="fat-h">' + titulo + '</h2><div class="fat-grid ' + cls + '">' + todos.filter(p => p.h === h).map(p => fatCelula(p, espId, todos, editavel)).join('') + '</div>';
    const definidas = (geral ? S.A.mf : S.mf).filter(m => m.valor != null && m.periodo_inicio.slice(0, 4) === String(ano)).length;
    return head +
      '<div class="filters"><span class="lbl">Ano</span>' + nav + '<span class="muted" style="font-size:13px;margin-left:6px">' +
      (definidas ? definidas + ' meta(s) definida(s) em ' + ano + '.' : 'Nenhuma meta definida em ' + ano + '.') +
      (editavel ? ' Toque em um período para definir a meta.' : geral ? ' Para definir metas, escolha uma área no menu.' : '') + '</span></div>' + painel +
      '<h2 class="fat-h" style="margin-top:8px">Metas detalhadas ' + (geral ? 'das empresas (soma das áreas)' : 'de ' + esc(esp.nome)) + '</h2>' +
      '<div class="fat-info">' + ic('alvo') + '<div><b>Como funciona:</b> a meta de 12 meses se desdobra em 2 semestres, 4 trimestres e 12 meses. Cada nível mostra a soma do nível abaixo e avisa quando ela não bate com a meta de cima. ' +
      'O realizado aparece quando as vendas das lojas estiverem ligadas ao BRV360.</div></div>' +
      sec('12 meses', 'ano', 'g1') + sec('6 meses', 'semestre', 'g2') + sec('3 meses', 'trimestre', 'g4') + sec('Metas mensais', 'mes', 'g6');
  }
};

// Plano de ação 5W2H de cada meta: [chave, pergunta, dica]
const W2H = [['oque', 'O quê? (What)', 'Ação principal para bater a meta'], ['porque', 'Por quê? (Why)', 'Motivo e resultado esperado'], ['onde', 'Onde? (Where)', 'Loja, canal ou local'],
  ['quando', 'Quando? (When)', 'Prazo ou período'], ['quem', 'Quem? (Who)', 'Responsável'], ['como', 'Como? (How)', 'Passos práticos'], ['quanto', 'Quanto custa? (How much)', 'Investimento previsto']];
const w2hPreenchido = pl => pl ? W2H.filter(([k]) => pl[k]).length : 0;
function formMetaFat(h, ini) {
  const reg = FAT.registro(h, ini, S.esp);
  const p = FAT.periodos(+ini.slice(0, 4)).find(x => x.h === h && x.ini === ini);
  if (!p) return;
  abrirModal('Meta de faturamento · ' + esc(p.nome), '<form id="fF"><p class="muted" style="margin:0 0 12px;font-size:13px">' + esc(espNome(S.esp)) + ' · ' + esc(FAT.NIVEIS[h]) + (p.meses > 1 ? ' (' + p.meses + ' meses)' : '') + '. Deixe em branco para voltar a "A configurar".</p>' +
    '<div class="field"><label>Meta de faturamento (R$)</label><input class="inp num" id="fV" inputmode="decimal" value="' + valorInput(reg && reg.valor) + '" placeholder="Em branco"></div>' +
    '<div class="field"><label>Observações</label><textarea class="inp" id="fO" maxlength="500">' + esc((reg && reg.observacoes) || '') + '</textarea></div>' +
    '<h4 style="margin:14px 0 4px">Plano de ação (5W2H)</h4><p class="muted" style="margin:0 0 8px;font-size:12.5px">Opcional. Preencha o que fizer sentido para esta meta.</p>' +
    W2H.map(([k, r, d]) => '<div class="field"><label>' + r + '</label>' + (k === 'como' || k === 'porque' || k === 'oque' ? '<textarea class="inp" data-w="' + k + '" maxlength="400" rows="2" placeholder="' + d + '">' + esc(((reg && reg.plano) || {})[k] || '') + '</textarea>' : '<input class="inp" data-w="' + k + '" maxlength="200" placeholder="' + d + '" value="' + esc(((reg && reg.plano) || {})[k] || '') + '">') + '</div>').join('') +
    '<div class="err" id="fErr"></div>' +
    '<div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="fS">Salvar</button></div></form>', {
    classe: 'sm', onMount: el => {
      $('#fF', el).onsubmit = async e => {
        e.preventDefault();
        const txt = $('#fV').value.trim();
        const valor = txt ? parseValor(txt) : null;
        if (txt && !(valor > 0)) return $('#fErr').textContent = 'Informe um valor maior que zero ou deixe em branco.';
        if (valor != null && valor >= 1e8) return $('#fErr').textContent = 'Valor alto demais. Confira o número digitado.';
        const obs = $('#fO').value.trim() || null;
        const pl = {}; $$('[data-w]', el).forEach(i => { const v = i.value.trim(); if (v) pl[i.dataset.w] = v; });
        const plano = Object.keys(pl).length ? pl : null;
        if (!reg && valor == null && !obs && !plano) { fecharModal(); return; }
        try {
          await act(() => reg ? DB.update('metas_faturamento', reg.id, { valor, observacoes: obs, plano })
            : DB.insert('metas_faturamento', { espaco_id: S.esp, horizonte: h, periodo_inicio: ini, valor, observacoes: obs, plano }),
          valor == null ? (plano ? 'Plano salvo; meta ainda a configurar.' : 'Meta apagada: voltou para "A configurar".') : 'Meta salva.', $('#fS'));
          fecharModal();
        } catch (err) { $('#fErr').textContent = err.message; }
      };
    }
  });
}

Object.assign(ACTIONS, {
  fatAno: el => { S.ui.fat.ano = FAT.ano() + (+el.dataset.v); render(); },
  editarMetaFat: el => { if (podeEditar() && S.esp !== 'todos') formMetaFat(el.dataset.h, el.dataset.ini); }
});
// Acessibilidade: Enter/Espaço abre a meta focada
document.addEventListener('keydown', e => {
  const el = e.target.closest && e.target.closest('.fat-edit');
  if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ACTIONS.editarMetaFat(el); }
});
