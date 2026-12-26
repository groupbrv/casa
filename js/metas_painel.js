/* BRV360 • Painel de metas por frente (empresas e renda pessoal), na aba Metas de faturamento.
   Frentes de empresa: Bravus, Bravinhos e Hub. Frentes de pessoa: vêm do banco (metas com "pessoa"
   preenchida, guardadas na área Casa). Empresas e renda pessoal só se somam no "Total geral".
   Metas e realizados manuais ficam no banco (metas_faturamento e faturamento_realizado).
   Realizado das lojas = vendas sincronizadas; Hub e pessoas = lançamento mensal. */
const MP = {
  frentes() {
    const id = slug => (S.espacos.find(e => e.slug === slug) || {}).id;
    return [
      { k: 'bravus', nome: 'Bravus', tipo: 'empresa', esp: id('bravus'), pessoa: null, auto: true },
      { k: 'bravinhos', nome: 'Bravinhos', tipo: 'empresa', esp: id('bravinhos'), pessoa: null, auto: true },
      { k: 'hub', nome: 'Hub', tipo: 'empresa', esp: id('hub'), pessoa: null, auto: false },
      ...[...new Set([...(S.A.mfP || []), ...(S.A.fr || [])].map(m => m.pessoa).filter(Boolean))].sort()
        .map(p => ({ k: p, nome: p.charAt(0).toUpperCase() + p.slice(1), tipo: 'pessoa', esp: id('casa'), pessoa: p, auto: false }))
    ].filter(f => f.esp);
  },
  linhasMeta: f => (f.pessoa ? (S.A.mfP || []).filter(m => m.pessoa === f.pessoa) : (S.A.mf || [])).filter(m => m.espaco_id === f.esp && m.valor != null),
  metaReg: (f, h, ini) => MP.linhasMeta(f).find(m => m.horizonte === h && m.periodo_inicio === ini),
  metaMes(f, mk) { const r = MP.metaReg(f, 'mes', mk + '-01'); return r ? +r.valor : null; },
  // meta do período: a gravada para o horizonte; sem ela, a soma dos meses
  metaPeriodo(f, P) {
    if (P.h !== 'mes') { const r = MP.metaReg(f, P.h, P.ini); if (r) return +r.valor; }
    const vs = P.meses.map(mk => MP.metaMes(f, mk)).filter(v => v != null);
    return vs.length ? r2(soma(vs)) : null;
  },
  realMes(f, mk) {
    if (mk + '-01' > S.hoje) return null;
    if (f.auto) return typeof FAT !== 'undefined' && FAT.realizado ? FAT.realizado({ ini: mk + '-01', meses: 1 }, f.esp) : null;
    const r = (S.A.fr || []).find(x => x.espaco_id === f.esp && (x.pessoa || null) === f.pessoa && x.competencia.slice(0, 7) === mk);
    return r ? +r.valor : null;
  },
  realPeriodo(f, P) {
    const vs = P.meses.filter(mk => mk + '-01' <= S.hoje).map(mk => MP.realMes(f, mk));
    if (!vs.length) return null;                 // período ainda não começou
    if (vs.every(v => v == null)) return f.auto ? null : 0;
    return r2(soma(vs.map(v => v || 0)));
  },
  periodo(tipo, ano, n) { // n: mês 1-12, trimestre 1-4, semestre 1-2
    const ini = tipo === 'ano' ? 1 : tipo === 'semestre' ? (n - 1) * 6 + 1 : tipo === 'trimestre' ? (n - 1) * 3 + 1 : n;
    const q = tipo === 'ano' ? 12 : tipo === 'semestre' ? 6 : tipo === 'trimestre' ? 3 : 1;
    const meses = Array.from({ length: q }, (_, i) => ano + '-' + String(ini + i).padStart(2, '0'));
    const nome = tipo === 'ano' ? 'Ano ' + ano : tipo === 'semestre' ? n + 'º semestre de ' + ano : tipo === 'trimestre' ? n + 'º trimestre de ' + ano : mesTitulo(meses[0]);
    return { h: tipo, ini: meses[0] + '-01', meses, nome, s: meses[0] + '-01', e: addMes(meses[q - 1], 1) + '-01' };
  },
  dias(a, b) { return Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5); },
  indicadores(meta, real, P) {
    const total = MP.dias(P.s, P.e);
    const passou = S.hoje < P.s ? 0 : S.hoje >= P.e ? total : MP.dias(P.s, S.hoje) + 1;
    const restDias = total - passou;
    const r = real || 0;
    const pct = meta ? r / meta : null;
    const falta = meta != null ? Math.max(0, r2(meta - r)) : null;
    const proj = real == null || passou === 0 ? null : passou >= total ? r : r2(r / passou * total);
    const mediaNec = meta == null ? null : falta === 0 ? 0 : restDias > 0 ? r2(falta / restDias) : null;
    return { meta, real, pct, falta, proj, mediaNec, total, passou, restDias };
  }
};

function mpFiltro() {
  const ano = FAT.ano(); const f = S.ui.mp = S.ui.mp || {};
  if (f.ano !== ano) { f.ano = ano; const atual = S.hoje.slice(0, 4) === String(ano); f.tipo = f.tipo || 'ano'; f.n = atual ? +S.hoje.slice(5, 7) : 1; }
  f.emp = f.emp || 'todas'; f.pes = f.pes || 'todas';
  return f;
}
function mpN(f) { const m = f.n || 1; return f.tipo === 'mes' ? m : f.tipo === 'trimestre' ? Math.ceil(m / 3) : f.tipo === 'semestre' ? Math.ceil(m / 6) : 1; }
function mpSelecionadas(F) {
  const f = mpFiltro();
  return F.filter(x => x.tipo === 'empresa' ? (f.emp === 'todas' || f.emp === x.k) && f.emp !== 'nenhuma' : (f.pes === 'todas' || f.pes === x.k) && f.pes !== 'nenhuma');
}
function mpBarra(pct, proj, meta) {
  const p = pct == null ? 0 : Math.min(1, pct); const pp = proj != null && meta ? Math.min(1, proj / meta) : null;
  const cor = pct == null ? 'var(--line)' : pct >= 1 ? 'var(--good)' : pp != null && pp >= 1 ? 'var(--chart)' : 'var(--warn)';
  return '<div style="position:relative;height:9px;border-radius:6px;background:var(--line);min-width:90px">' + (pp != null ? '<i style="position:absolute;left:0;top:0;bottom:0;border-radius:6px;width:' + (pp * 100).toFixed(1) + '%;background:var(--chart);opacity:.18"></i>' : '') + '<i style="position:absolute;left:0;top:0;bottom:0;border-radius:6px;width:' + (p * 100).toFixed(1) + '%;background:' + cor + '"></i></div>';
}
function mpLinha(nome, sub, I, cls) {
  const pc = I.pct == null ? '—' : (Math.round(I.pct * 1000) / 10).toLocaleString('pt-BR') + '%';
  return '<tr class="' + (cls || '') + '"><td class="desc"><b>' + nome + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</td>' +
    '<td class="r num">' + (I.meta != null ? brl0(I.meta) : '<span class="muted">A configurar</span>') + '</td>' +
    '<td class="r num">' + (I.real != null ? brl0(I.real) : '<span class="muted">—</span>') + '</td>' +
    '<td class="r num">' + pc + '</td><td class="r num">' + (I.falta != null ? brl0(I.falta) : '—') + '</td>' +
    '<td class="r num">' + (I.proj != null ? brl0(I.proj) : '—') + '</td><td class="r num">' + (I.mediaNec != null ? brl0(I.mediaNec) + '/dia' : '—') + '</td>' +
    '<td style="width:15%">' + mpBarra(I.pct, I.proj, I.meta) + '</td></tr>';
}
function mpSoma(lista, P) {
  const metas = lista.map(x => x.I.meta).filter(v => v != null), reais = lista.map(x => x.I.real).filter(v => v != null);
  return MP.indicadores(metas.length ? r2(soma(metas)) : null, reais.length ? r2(soma(reais)) : null, P);
}
function metasPainel(ano) {
  if (S.mfErro) return '';
  const F = MP.frentes(); if (!F.length) return '';
  const f = mpFiltro(); const P = MP.periodo(f.tipo, ano, mpN(f));
  const sel = mpSelecionadas(F).map(x => ({ x, I: MP.indicadores(MP.metaPeriodo(x, P), MP.realPeriodo(x, P), P) }));
  const emp = sel.filter(s => s.x.tipo === 'empresa'), pes = sel.filter(s => s.x.tipo === 'pessoa');
  const IE = emp.length ? mpSoma(emp, P) : null, IP = pes.length ? mpSoma(pes, P) : null;
  const IT = emp.length && pes.length ? mpSoma(sel, P) : null;
  const optN = f.tipo === 'ano' ? '' : '<select class="inp" style="width:auto" data-mp="n">' + (f.tipo === 'mes' ? Array.from({ length: 12 }, (_, i) => '<option value="' + (i + 1) + '"' + (mpN(f) === i + 1 ? ' selected' : '') + '>' + mesTitulo(ano + '-' + String(i + 1).padStart(2, '0')) + '</option>').join('')
    : Array.from({ length: f.tipo === 'trimestre' ? 4 : 2 }, (_, i) => '<option value="' + (f.tipo === 'trimestre' ? i * 3 + 1 : i * 6 + 1) + '"' + (mpN(f) === i + 1 ? ' selected' : '') + '>' + (i + 1) + 'º ' + f.tipo + '</option>').join('')) + '</select>';
  const s = (k, ops) => '<select class="inp" style="width:auto;min-width:0" data-mp="' + k + '">' + ops.map(([v, t]) => '<option value="' + v + '"' + (f[k] === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  const grp = (rot, html) => '<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:nowrap"><span class="lbl">' + rot + '</span>' + html + '</span>';
  const filtros = '<div class="filters" style="flex-wrap:wrap;gap:10px">' + grp('Empresa', s('emp', [['todas', 'Todas'], ...F.filter(x => x.tipo === 'empresa').map(x => [x.k, x.nome]), ['nenhuma', 'Nenhuma']])) +
    grp('Pessoa', s('pes', [['todas', 'Todas'], ...F.filter(x => x.tipo === 'pessoa').map(x => [x.k, x.nome]), ['nenhuma', 'Nenhuma']])) +
    grp('Período', s('tipo', [['mes', 'Mês'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['ano', 'Ano']]) + optN) +
    (podeEditar() ? '<span class="grow"></span><button class="btn sm" data-a="mpEditar">Editar metas</button><button class="btn sm" data-a="mpReal">Lançar realizado</button>' : '') + '</div>';
  const kpiCard = (t, I, sub) => I ? '<div class="kpi"><div class="l">' + t + '</div><div class="v num">' + (I.meta != null ? brl0(I.meta) : 'A configurar') + '</div><div class="s">' + sub + ' · realizado ' + (I.real != null ? brl0(I.real) : '—') + (I.pct != null ? ' (' + Math.round(I.pct * 100) + '%)' : '') + '</div><div style="margin-top:8px">' + mpBarra(I.pct, I.proj, I.meta) + '</div></div>' : '';
  const tbl = '<div class="tbl-wrap"><table class="tbl static"><thead><tr><th>Frente</th><th class="r">Meta</th><th class="r">Realizado</th><th class="r">Atingido</th><th class="r">Falta</th><th class="r">Projeção</th><th class="r">Média diária necessária</th><th>Progresso</th></tr></thead><tbody>' +
    emp.map(e => mpLinha(e.x.nome, 'Empresa · ' + (e.x.auto ? 'realizado das vendas' : 'realizado lançado'), e.I)).join('') +
    (IE && emp.length > 1 ? mpLinha('Faturamento empresarial', 'soma das empresas', IE, 'tot') : '') +
    pes.map(e => mpLinha(e.x.nome, 'Renda pessoal · realizado lançado', e.I)).join('') +
    (IT ? mpLinha('Total geral', 'empresas + renda pessoal, sem duplicidade', IT, 'tot') : '') + '</tbody></table></div>';
  // comparativo mês a mês do ano (frentes filtradas)
  const meses = MP.periodo('ano', ano).meses;
  const serie = meses.map(mk => { const ms = sel.map(s => MP.metaMes(s.x, mk)).filter(v => v != null); const rs = sel.map(s => MP.realMes(s.x, mk)).filter(v => v != null); return { mk, meta: ms.length ? soma(ms) : 0, real: rs.length ? soma(rs) : null }; });
  const max = Math.max(1, ...serie.map(x => Math.max(x.meta, x.real || 0)));
  const graf = '<div class="card" style="margin-top:14px"><h3>Meta × realizado por mês · ' + ano + '<span class="r" style="font-size:12px"><i style="display:inline-block;width:10px;height:10px;background:var(--line);margin-right:4px"></i>meta <i style="display:inline-block;width:10px;height:10px;background:var(--chart);margin:0 4px 0 10px"></i>realizado</span></h3>' +
    '<div style="display:grid;grid-template-columns:repeat(12,1fr);gap:6px;align-items:end;height:160px">' + serie.map(x => '<div title="' + mesTitulo(x.mk) + ': meta ' + brl0(x.meta) + ' · realizado ' + (x.real != null ? brl0(x.real) : '—') + '" style="display:flex;gap:2px;align-items:end;height:100%"><i style="flex:1;background:var(--line);border-radius:3px 3px 0 0;height:' + (x.meta / max * 100).toFixed(1) + '%"></i><i style="flex:1;background:var(--chart);border-radius:3px 3px 0 0;height:' + ((x.real || 0) / max * 100).toFixed(1) + '%"></i></div>').join('') + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(12,1fr);gap:6px;font-size:11px;text-align:center" class="muted">' + serie.map(x => '<span>' + mesLabel(x.mk).slice(0, 3) + '</span>').join('') + '</div></div>';
  const IG = IT || IE || IP;
  return '<div class="card" style="margin:6px 0 18px"><h3 style="margin-bottom:4px">Painel de metas · ' + esc(P.nome) + '</h3><p class="muted" style="margin:0 0 10px;font-size:12.5px">' +
    (IG ? (IG.passou === 0 ? 'Período ainda não começou: realizado e projeção aparecem com o primeiro dia de resultado.' : IG.passou >= IG.total ? 'Período encerrado.' : IG.passou + ' de ' + IG.total + ' dias decorridos; projeção pelo ritmo atual.') : '') +
    ' Faturamento empresarial e renda pessoal são acompanhados separadamente e só se somam no total geral.</p>' + filtros +
    mpAtingimento(sel, IE, IP, IT, P, F) + mpMensal(sel, ano, F) +
    '<div class="kpis" style="margin-top:14px">' + kpiCard('Faturamento empresarial', IE, emp.map(e => e.x.nome).join(' + ')) + kpiCard('Renda pessoal', IP, pes.map(e => e.x.nome).join(' + ')) + kpiCard('Total geral', IT, 'sem duplicidade') + '</div>' +
    '<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Ver tabela com todos os indicadores</summary><div style="margin-top:8px">' + tbl + '</div></details></div>';
}

/* ---------- edição (grava no banco) ---------- */
async function mpSalvarMeta(fr, h, ini, valor) {
  const reg = MP.metaReg(fr, h, ini) || ((fr.pessoa ? S.A.mfP : S.A.mf) || []).find(m => m.espaco_id === fr.esp && m.horizonte === h && m.periodo_inicio === ini);
  if (reg) { if (valor == null) await DB.update('metas_faturamento', reg.id, { valor: null }); else if (+reg.valor !== valor) await DB.update('metas_faturamento', reg.id, { valor }); }
  else if (valor != null) await DB.insert('metas_faturamento', { espaco_id: fr.esp, pessoa: fr.pessoa, horizonte: h, periodo_inicio: ini, valor });
}
function mpEditar() {
  const ano = FAT.ano(); const F = MP.frentes(); const meses = MP.periodo('ano', ano).meses;
  abrirModal('Metas mensais de ' + ano, '<form id="fMp"><p class="muted" style="margin:0 0 10px;font-size:12.5px">Edite qualquer mês. Ao salvar, as metas de trimestre, semestre e ano de cada frente são recalculadas pela soma dos meses e gravadas no banco.</p>' +
    '<div class="tbl-wrap" style="box-shadow:none;overflow:auto"><table class="tbl static"><thead><tr><th>Mês</th>' + F.map(x => '<th class="r">' + x.nome + (x.tipo === 'pessoa' ? ' <small class="muted">(pessoal)</small>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
    meses.map(mk => '<tr><td>' + mesTitulo(mk) + '</td>' + F.map(x => '<td><input class="inp num" style="width:110px;text-align:right" inputmode="decimal" data-f="' + x.k + '" data-m="' + mk + '" value="' + valorInput(MP.metaMes(x, mk)) + '" placeholder="—"></td>').join('') + '</tr>').join('') +
    '</tbody></table></div><div class="err" id="mpErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="mpS">Salvar metas</button></div></form>', {
    classe: 'lg', onMount: el => { $('#fMp', el).onsubmit = async ev => { ev.preventDefault();
      const novos = {}; let erro = '';
      $$('[data-f]', el).forEach(i => { const t = i.value.trim(); const v = t ? parseValor(t) : null; if (t && !(v > 0 && v < 1e8)) erro = 'Valor inválido em ' + mesTitulo(i.dataset.m) + '.'; (novos[i.dataset.f] = novos[i.dataset.f] || {})[i.dataset.m] = v; });
      if (erro) return $('#mpErr').textContent = erro;
      try {
        await act(async () => {
          for (const x of F) {
            const nv = novos[x.k] || {}; let mudou = false;
            for (const mk of meses) { const v = nv[mk] ?? null; if ((MP.metaMes(x, mk) ?? null) !== v) { mudou = true; await mpSalvarMeta(x, 'mes', mk + '-01', v); } }
            if (!mudou) continue;
            const somaDe = ms => { const vs = ms.map(mk => nv[mk]).filter(v => v != null); return vs.length ? r2(soma(vs)) : null; };
            for (const t of [['trimestre', 3], ['semestre', 6], ['ano', 12]]) for (let i = 0; i < 12; i += t[1]) await mpSalvarMeta(x, t[0], meses[i] + '-01', somaDe(meses.slice(i, i + t[1])));
          }
        }, 'Metas salvas e indicadores recalculados.', $('#mpS'));
        fecharModal();
      } catch (e) { $('#mpErr').textContent = e.message; } }; }
  });
}
function mpReal() {
  const ano = FAT.ano(); const F = MP.frentes().filter(x => !x.auto); const meses = MP.periodo('ano', ano).meses;
  const reg = (x, mk) => (S.A.fr || []).find(r => r.espaco_id === x.esp && (r.pessoa || null) === x.pessoa && r.competencia.slice(0, 7) === mk);
  abrirModal('Realizado de ' + ano + ' (lançamento mensal)', '<form id="fRe"><p class="muted" style="margin:0 0 10px;font-size:12.5px">Bravus e Bravinhos vêm das vendas sincronizadas. Aqui entram as frentes sem integração.</p>' +
    '<div class="tbl-wrap" style="box-shadow:none"><table class="tbl static"><thead><tr><th>Mês</th>' + F.map(x => '<th class="r">' + x.nome + '</th>').join('') + '</tr></thead><tbody>' +
    meses.map(mk => '<tr><td>' + mesTitulo(mk) + '</td>' + F.map(x => { const r = reg(x, mk); return '<td><input class="inp num" style="width:120px;text-align:right" inputmode="decimal" data-f="' + x.k + '" data-m="' + mk + '" value="' + (r ? valorInput(r.valor) : '') + '"' + (mk + '-01' > S.hoje ? ' disabled placeholder="futuro"' : ' placeholder="—"') + '></td>'; }).join('') + '</tr>').join('') +
    '</tbody></table></div><div class="err" id="reErr"></div><div class="mf"><button type="button" class="btn" data-a="fechar">Cancelar</button><button class="btn pri" id="reS">Salvar realizado</button></div></form>', {
    onMount: el => { $('#fRe', el).onsubmit = async ev => { ev.preventDefault();
      const itens = []; let erro = '';
      $$('[data-f]:not([disabled])', el).forEach(i => { const t = i.value.trim(); const v = t ? parseValor(t) : null; if (t && !(v >= 0 && v < 1e8)) erro = 'Valor inválido em ' + mesTitulo(i.dataset.m) + '.'; itens.push({ x: F.find(x => x.k === i.dataset.f), mk: i.dataset.m, v }); });
      if (erro) return $('#reErr').textContent = erro;
      try {
        await act(async () => { for (const it of itens) { const r = reg(it.x, it.mk);
          if (r && it.v == null) await DB.update('faturamento_realizado', r.id, { excluido_em: new Date().toISOString() });
          else if (r && +r.valor !== it.v) await DB.update('faturamento_realizado', r.id, { valor: it.v });
          else if (!r && it.v != null) await DB.insert('faturamento_realizado', { espaco_id: it.x.esp, pessoa: it.x.pessoa, competencia: it.mk + '-01', valor: it.v }); } }, 'Realizado salvo.', $('#reS'));
        fecharModal();
      } catch (e) { $('#reErr').textContent = e.message; } }; }
  });
}
Object.assign(ACTIONS, { mpEditar: () => mpEditar(), mpReal: () => mpReal() });
document.addEventListener('change', ev => {
  const i = ev.target; if (!i.matches || !i.matches('[data-mp]')) return;
  const f = mpFiltro(); const k = i.dataset.mp;
  if (k === 'n') f.n = +i.value; else f[k] = i.value;
  // escolher uma empresa mostra só ela; escolher uma pessoa mostra só ela (sem somar frentes de naturezas diferentes)
  if (k === 'emp') f.pes = i.value === 'todas' ? 'todas' : 'nenhuma';
  if (k === 'pes') f.emp = i.value === 'todas' ? 'todas' : 'nenhuma';
  render();
});

/* ---------- resumo no Dashboard (Visão geral) ---------- */
function metasResumoDash() {
  if (S.mfErro || typeof FAT === 'undefined') return '';
  const F = MP.frentes(); const mk = S.hoje.slice(0, 7); const P = MP.periodo('mes', +mk.slice(0, 4), +mk.slice(5, 7));
  const itens = F.map(x => ({ x, I: MP.indicadores(MP.metaPeriodo(x, P), MP.realPeriodo(x, P), P) })).filter(s => s.I.meta != null);
  if (!itens.length) return '';
  const emp = itens.filter(s => s.x.tipo === 'empresa'), pes = itens.filter(s => s.x.tipo === 'pessoa');
  const li = (n, I) => '<div style="display:grid;grid-template-columns:120px 1fr 150px;gap:10px;align-items:center;padding:5px 0;font-size:13px"><span>' + n + '</span>' + mpBarra(I.pct, I.proj, I.meta) + '<span class="num" style="text-align:right">' + (I.real != null ? brl0(I.real) : '—') + ' / ' + brl0(I.meta) + '</span></div>';
  return '<div class="card" style="margin-top:16px"><h3>Metas de ' + mesTitulo(mk) + '<a class="r" href="#/faturamento" style="font-size:12.5px">ver painel</a></h3>' +
    emp.map(s => li(s.x.nome, s.I)).join('') + (emp.length > 1 ? li('<b>Empresas</b>', mpSoma(emp, P)) : '') + pes.map(s => li(s.x.nome + ' <span class="muted">(pessoal)</span>', s.I)).join('') + '</div>';
}
const mpPainelHtml = PAGES.painel.html;
PAGES.painel.html = function () { const h = mpPainelHtml.apply(this, arguments); return S.esp === 'todos' ? h + metasResumoDash() : h; };

/* ---------- visão de atingimento do plano (gráficos) ---------- */
// Cores por fonte: categórica fixa (validada para daltonismo nos pares adjacentes); status reservados a acima/atenção/abaixo.
const MP_COR = { bravus: '#257de0', bravinhos: '#f47230', hub: '#00b894' }; const MP_COR_PESSOA = ['#f2a600', '#ee7fac', '#6a4ce2'];
function mpCor(x, F) { if (MP_COR[x.k]) return MP_COR[x.k]; const ps = F.filter(f => f.tipo === 'pessoa'); return MP_COR_PESSOA[Math.max(0, ps.findIndex(p => p.k === x.k)) % MP_COR_PESSOA.length]; }
const mpPct = (v, c = 0) => v == null ? '—' : (Math.round(v * 100 * 10 ** c) / 10 ** c).toLocaleString('pt-BR') + '%';
function mpStatus(I) {
  if (I.meta == null) return { k: 'na', t: 'Sem meta', ic: '○', cor: 'var(--muted)', bg: 'var(--line)' };
  if (!I.passou) return { k: 'ag', t: 'Aguardando início', ic: '◷', cor: 'var(--muted)', bg: 'var(--line)' };
  const r = I.proj != null && I.meta ? I.proj / I.meta : 0;
  if (r >= 1) return { k: 'ok', t: 'Acima do plano', ic: '▲', cor: 'var(--good)', bg: 'var(--good-soft)' };
  if (r >= 0.9) return { k: 'at', t: 'Atenção', ic: '●', cor: 'var(--warn)', bg: 'var(--warn-soft)' };
  return { k: 'ab', t: 'Abaixo do plano', ic: '▼', cor: 'var(--crit)', bg: 'var(--crit-soft)' };
}
const mpChip = s => '<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:' + s.bg + ';color:' + s.cor + '"><span aria-hidden="true">' + s.ic + '</span>' + s.t + '</span>';
// barra-bala: trilho = meta (100%), preenchido = realizado, fantasma = projeção, traço = ritmo esperado até hoje
function mpBala(I, cor, alto) {
  const h = alto || 14; const esc_ = Math.max(1, I.meta || 1, I.proj || 0, I.real || 0); const w = v => Math.max(0, Math.min(100, (v || 0) / esc_ * 100));
  const ritmo = I.meta && I.passou ? I.meta * I.passou / I.total : null;
  const tip = 'Meta ' + (I.meta != null ? brl0(I.meta) : '—') + ' · Realizado ' + (I.real != null ? brl0(I.real) : '—') + ' (' + mpPct(I.pct) + ')' + (I.proj != null ? ' · Projeção ' + brl0(I.proj) + ' (' + mpPct(I.meta ? I.proj / I.meta : null) + ')' : '') + (ritmo != null ? ' · Esperado até hoje ' + brl0(ritmo) : '');
  return '<div data-tip="' + esc(tip) + '" style="position:relative;height:' + (h + 10) + 'px;padding:5px 0;cursor:default">' +
    '<div style="position:absolute;left:0;top:5px;height:' + h + 'px;width:' + w(I.meta) + '%;background:var(--chart-track);border-radius:4px"></div>' +
    (I.proj != null ? '<div style="position:absolute;left:0;top:5px;height:' + h + 'px;width:' + w(I.proj) + '%;border-radius:4px;background:repeating-linear-gradient(45deg,' + cor + '33 0 4px,' + cor + '14 4px 8px);border:1px dashed ' + cor + '88"></div>' : '') +
    '<div style="position:absolute;left:0;top:5px;height:' + h + 'px;width:' + w(I.real) + '%;background:' + cor + ';border-radius:4px"></div>' +
    (ritmo != null ? '<div title="esperado até hoje" style="position:absolute;top:1px;height:' + (h + 8) + 'px;left:' + w(ritmo) + '%;border-left:2px dotted var(--ink,#1B2A4A)"></div>' : '') +
    (I.meta ? '<div style="position:absolute;top:0;height:' + (h + 10) + 'px;left:calc(' + w(I.meta) + '% - 1px);border-left:2px solid var(--navy)"></div>' : '') + '</div>';
}
function mpTile(rot, val, sub, extra) { return '<div style="min-width:0;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:#fff"><div class="muted" style="font-size:12.5px">' + rot + '</div><div class="num" style="font-size:24px;font-weight:800;margin:4px 0 2px;letter-spacing:-.02em">' + val + '</div><div class="muted" style="font-size:12.5px">' + sub + '</div>' + (extra || '') + '</div>'; }
function mpAtingimento(sel, IE, IP, IT, P, F) {
  const IG = IT || IE || IP; if (!IG) return '';
  const st = mpStatus(IG); const corG = 'var(--navy)';
  const ritmoAtual = IG.passou && IG.real != null ? IG.real / IG.passou : null;
  const titulo = sel.length === 1 ? sel[0].x.nome + (sel[0].x.tipo === 'pessoa' ? ' · renda pessoal' : ' · empresa') : IT ? 'Total geral (empresas + renda pessoal)' : IE ? 'Faturamento empresarial' : 'Renda pessoal';
  let h = '<div style="display:grid;grid-template-columns:minmax(260px,1.1fr) 2fr;gap:18px;align-items:stretch;margin:14px 0 6px" class="mp-hero">' +
    '<div style="padding:18px;border-radius:14px;background:var(--navy);color:#fff"><div style="opacity:.8;font-size:13px">Atingimento do plano · ' + esc(P.nome) + '</div><div style="font-size:12px;opacity:.65">' + titulo + '</div>' +
    '<div class="num" style="font-size:44px;font-weight:800;line-height:1.1;margin:10px 0 2px">' + mpPct(IG.pct, 1) + '</div><div style="font-size:13px;opacity:.85">' + (IG.real != null ? brl0(IG.real) : 'R$ 0') + ' de ' + brl0(IG.meta || 0) + '</div>' +
    '<div style="margin-top:12px;background:rgba(255,255,255,.12);border-radius:6px;height:10px;position:relative;overflow:hidden"><i style="position:absolute;left:0;top:0;bottom:0;width:' + Math.min(100, (IG.pct || 0) * 100) + '%;background:#fff;border-radius:6px"></i></div>' +
    '<div style="margin-top:12px">' + mpChip(st) + '</div></div>' +
    '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">' +
    mpTile('Falta para o plano', IG.falta != null ? brl0(IG.falta) : '—', IG.meta ? mpPct(1 - Math.min(1, IG.pct || 0), 1) + ' do plano ainda por realizar' : '') +
    mpTile('Projeção de fechamento', IG.proj != null ? brl0(IG.proj) : '—', IG.proj != null && IG.meta ? mpPct(IG.proj / IG.meta, 1) + ' do plano no ritmo atual' : 'aparece com o primeiro dia de resultado') +
    mpTile('Média diária necessária', IG.mediaNec != null ? brl0(IG.mediaNec) : '—', IG.restDias ? IG.restDias + ' dia(s) restantes' + (ritmoAtual != null ? ' · ritmo atual ' + brl0(ritmoAtual) + '/dia' : '') : 'período encerrado') +
    mpTile('Tempo decorrido', mpPct(IG.total ? IG.passou / IG.total : 0, 0), IG.passou + ' de ' + IG.total + ' dias do período') +
    '</div></div>';
  // por fonte
  const linhas = sel.map(s => { const st2 = mpStatus(s.I); const cor = mpCor(s.x, F);
    return '<div style="display:grid;grid-template-columns:170px 1fr 230px;gap:14px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)">' +
      '<div><div style="font-weight:700"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:' + cor + ';margin-right:6px"></i>' + esc(s.x.nome) + '</div><div class="muted" style="font-size:12px">' + (s.x.tipo === 'pessoa' ? 'Renda pessoal' : 'Empresa') + '</div></div>' +
      mpBala(s.I, cor) +
      '<div style="text-align:right"><div class="num" style="font-weight:700">' + (s.I.real != null ? brl0(s.I.real) : 'R$ 0') + ' <span class="muted" style="font-weight:400">/ ' + (s.I.meta != null ? brl0(s.I.meta) : '—') + '</span></div>' +
      '<div style="font-size:12px;margin:2px 0 4px" class="muted">' + mpPct(s.I.pct) + ' atingido · falta ' + (s.I.falta != null ? brl0(s.I.falta) : '—') + (s.I.proj != null && s.I.meta ? ' · proj. ' + mpPct(s.I.proj / s.I.meta) : '') + '</div>' + mpChip(st2) + '</div></div>'; }).join('');
  h += '<div style="margin-top:18px"><h4 style="margin:0 0 2px">Atingimento por fonte de faturamento</h4><div class="muted" style="font-size:12.5px;margin-bottom:4px">Barra cheia = realizado · listrada = projeção de fechamento · linha escura = meta · pontilhado = esperado até hoje. Passe o mouse para ver os valores.</div>' + linhas + '</div>';
  // desvio projetado x plano (quem sobressai / quem falha)
  const desv = sel.filter(s => s.I.meta).map(s => ({ s, d: s.I.proj != null ? s.I.proj - s.I.meta : null }));
  if (desv.some(x => x.d != null)) {
    const m = Math.max(1, ...desv.map(x => Math.abs(x.d || 0)));
    h += '<div style="margin-top:18px"><h4 style="margin:0 0 6px">Desvio projetado em relação ao plano</h4>' + desv.sort((a, b) => (b.d || 0) - (a.d || 0)).map(({ s, d }) => {
      const pos = (d || 0) >= 0; const w = Math.abs(d || 0) / m * 50;
      return '<div style="display:grid;grid-template-columns:170px 1fr 150px;gap:14px;align-items:center;padding:5px 0"><span>' + esc(s.x.nome) + '</span><div style="position:relative;height:16px;background:linear-gradient(90deg,transparent calc(50% - 1px),#c9d1dc calc(50% - 1px),#c9d1dc calc(50% + 1px),transparent calc(50% + 1px))">' +
        (d != null ? '<i data-tip="' + esc(s.x.nome + ': ' + (pos ? '+' : '−') + brl0(Math.abs(d)) + ' em relação à meta') + '" style="position:absolute;top:2px;height:12px;border-radius:4px;' + (pos ? 'left:50%;background:#257de0' : 'right:50%;background:#ec4647') + ';width:' + w + '%"></i>' : '') + '</div>' +
        '<span class="num" style="text-align:right;font-weight:600">' + (d == null ? '<span class="muted">sem projeção</span>' : (pos ? '▲ +' : '▼ −') + brl0(Math.abs(d))) + '</span></div>'; }).join('') +
      '<div class="muted" style="font-size:12px">À direita: projeta fechar acima da meta · à esquerda: abaixo.</div></div>';
  }
  // composição: meta x realizado por fonte (100%)
  const comp = (rot, val) => { const tot = soma(sel.map(s => val(s) || 0)); if (!tot) return '<div style="display:grid;grid-template-columns:110px 1fr;gap:10px;align-items:center;margin:6px 0"><span class="muted" style="font-size:12.5px">' + rot + '</span><span class="muted" style="font-size:12.5px">sem valores ainda</span></div>';
    return '<div style="display:grid;grid-template-columns:110px 1fr;gap:10px;align-items:center;margin:6px 0"><span class="muted" style="font-size:12.5px">' + rot + '</span><div style="display:flex;gap:2px;height:22px">' + sel.map(s => { const v = val(s) || 0; if (!v) return ''; const p = v / tot;
      return '<div data-tip="' + esc(s.x.nome + ': ' + brl0(v) + ' (' + mpPct(p, 1) + ')') + '" style="flex:' + p + ';background:' + mpCor(s.x, F) + ';border-radius:4px;color:#fff;font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap">' + (p >= 0.08 ? esc(s.x.nome) + ' ' + mpPct(p) : '') + '</div>'; }).join('') + '</div></div>'; };
  h += '<div style="margin-top:18px"><h4 style="margin:0 0 4px">Participação de cada fonte</h4>' + comp('Na meta', s => s.I.meta) + comp('No realizado', s => s.I.real) + '</div>';
  return h;
}
// gráfico mensal: realizado empilhado por fonte + marcador da meta
function mpMensal(sel, ano, F) {
  const meses = MP.periodo('ano', ano).meses;
  const dados = meses.map(mk => ({ mk, meta: soma(sel.map(s => MP.metaMes(s.x, mk) || 0)), partes: sel.map(s => ({ s, v: MP.realMes(s.x, mk) || 0 })) }));
  const max = Math.max(1, ...dados.map(d => Math.max(d.meta, soma(d.partes.map(p => p.v))))) * 1.08;
  const H = 180;
  const col = d => { const real = soma(d.partes.map(p => p.v));
    const tip = mesTitulo(d.mk) + ' · meta ' + brl0(d.meta) + ' · realizado ' + brl0(real) + (d.meta ? ' (' + mpPct(real / d.meta) + ')' : '') + d.partes.filter(p => p.v).map(p => ' · ' + p.s.x.nome + ' ' + brl0(p.v)).join('');
    return '<div data-tip="' + esc(tip) + '" style="position:relative;height:' + H + 'px;display:flex;flex-direction:column-reverse;align-items:center;cursor:default">' +
      '<div style="width:60%;display:flex;flex-direction:column-reverse;gap:2px">' + d.partes.filter(p => p.v).map(p => '<i style="display:block;height:' + (p.v / max * H) + 'px;background:' + mpCor(p.s.x, F) + ';border-radius:2px"></i>').join('') + '</div>' +
      (d.meta ? '<div style="position:absolute;left:8%;right:8%;bottom:' + (d.meta / max * H) + 'px;border-top:2px solid var(--navy)"></div>' : '') + '</div>'; };
  return '<div class="card" style="margin-top:14px;box-shadow:none;border:1px solid var(--line)"><h3 style="margin-bottom:2px">Meta × realizado por mês · ' + ano + '</h3><div class="muted" style="font-size:12.5px;margin-bottom:10px">Colunas = realizado por fonte · linha escura = meta do mês</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;margin-bottom:8px">' + sel.map(s => '<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:' + mpCor(s.x, F) + ';margin-right:5px"></i>' + esc(s.x.nome) + '</span>').join('') + '<span><i style="display:inline-block;width:14px;border-top:2px solid var(--navy);vertical-align:middle;margin-right:5px"></i>Meta</span></div>' +
    '<div style="display:grid;grid-template-columns:repeat(12,1fr);gap:4px;border-bottom:1px solid var(--line)">' + dados.map(col).join('') + '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(12,1fr);gap:4px;font-size:11px;text-align:center;margin-top:4px" class="muted">' + dados.map(d => '<span>' + mesLabel(d.mk).slice(0, 3) + '<br>' + (d.meta ? Math.round(d.meta / 1000) + ' mil' : '') + '</span>').join('') + '</div></div>';
}
// dica ao passar o mouse
(function () {
  let tip = null;
  document.addEventListener('mouseover', ev => { const t = ev.target.closest && ev.target.closest('[data-tip]'); if (!t) { if (tip) tip.style.display = 'none'; return; }
    if (!tip) { tip = document.createElement('div'); tip.setAttribute('role', 'tooltip'); tip.style.cssText = 'position:fixed;z-index:9999;max-width:320px;padding:8px 10px;border-radius:8px;background:#1B2A4A;color:#fff;font-size:12.5px;line-height:1.45;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.18)'; document.body.appendChild(tip); }
    tip.textContent = t.dataset.tip; tip.style.display = 'block'; });
  document.addEventListener('mousemove', ev => { if (tip && tip.style.display === 'block') { tip.style.left = Math.min(innerWidth - 330, ev.clientX + 14) + 'px'; tip.style.top = (ev.clientY + 16) + 'px'; } });
})();
