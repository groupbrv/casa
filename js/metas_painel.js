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
  const s = (k, ops) => '<select class="inp" style="width:auto" data-mp="' + k + '">' + ops.map(([v, t]) => '<option value="' + v + '"' + (f[k] === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  const filtros = '<div class="filters" style="flex-wrap:wrap;gap:8px"><span class="lbl">Empresa</span>' + s('emp', [['todas', 'Todas'], ...F.filter(x => x.tipo === 'empresa').map(x => [x.k, x.nome]), ['nenhuma', 'Nenhuma']]) +
    '<span class="lbl">Pessoa</span>' + s('pes', [['todas', 'Todas'], ...F.filter(x => x.tipo === 'pessoa').map(x => [x.k, x.nome]), ['nenhuma', 'Nenhuma']]) +
    '<span class="lbl">Período</span>' + s('tipo', [['mes', 'Mês'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['ano', 'Ano']]) + optN +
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
    (IG ? (IG.passou === 0 ? 'Período ainda não começou: projeção aparece com o primeiro dia de resultado.' : IG.passou >= IG.total ? 'Período encerrado.' : IG.passou + ' de ' + IG.total + ' dias decorridos; projeção pelo ritmo atual.') : '') +
    ' Faturamento empresarial e renda pessoal são acompanhados separadamente e só se somam no total geral.</p>' + filtros +
    '<div class="kpis" style="margin-top:10px">' + kpiCard('Faturamento empresarial', IE, emp.map(e => e.x.nome).join(' + ')) + kpiCard('Renda pessoal', IP, pes.map(e => e.x.nome).join(' + ')) + kpiCard('Total geral', IT, 'sem duplicidade') + '</div>' +
    tbl + graf + '</div>';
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
