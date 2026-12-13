'use strict';
// Research section: hand-researched 2027 bank house views (data/bank_outlooks.json). Static content, not refreshed by the data job.
// Three views: Dashboard (#outlooks), Bank by Bank (#banks), Dataroom (#dataroom).
(async function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, c, txt) => { const e = document.createElement(tag); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const ext = (u, txt) => { const a = el('a', null, txt); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const dLong = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const getJ = async (u) => { try { const r = await fetch(u + '?v=' + Date.now(), { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const root = $('ol-root'); if (!root) return;
  const [D, IX, PO, MA] = await Promise.all([getJ('data/bank_outlooks.json'), getJ('data/indexes.json'), getJ('data/policy.json'), getJ('data/macro.json')]);
  if (!D || !D.banks) { root.append(el('p', 'k', 'Bank outlooks could not be loaded.')); return; }
  const B = D.banks;
  const UN = (bk) => bk.status === 'unreleased';
  const NREL = B.filter((b) => !UN(b)).length;
  const asOf = dLong(D.as_of);
  const dates = (id) => { const e = $(id); if (e) e.replaceChildren(document.createTextNode(NREL + ' of ' + B.length + ' banks released · researched '), el('b', null, asOf)); };
  ['ol-dates', 'bk-dates', 'dr-dates'].forEach(dates);

  const WORD = { b: 'Bullish', n: 'Neutral', r: 'Bearish' };
  const TWORD = { b: 'Favoured', n: 'Neutral', r: 'Cautious' };
  const goBank = (k) => {
    if (window.mtNav) window.mtNav('banks');
    requestAnimationFrame(() => { const c = $('ol-' + k); if (!c) return; c.scrollIntoView({ block: 'start' }); scrollBy(0, -120); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); });
  };
  const bankBtn = (bk, label) => { const b = el('button', 'ol-bank', label || bk.short); b.type = 'button'; b.dataset.tip = bk.name + (UN(bk) ? ' · 2027 outlook unreleased' : ' · ' + bk.title + ' · tap for detail'); b.addEventListener('click', (e) => { e.stopPropagation(); goBank(bk.key); }); return b; };
  const nameCell = (bk) => { const td = el('td', 'nm ol-nm'); td.append(bankBtn(bk)); return td; };
  const unrel = (span) => { const td = el('td', 'ol-un', 'Unreleased'); if (span) td.colSpan = span; return td; };
  const dot = (sig, bk, label, words) => {
    const td = el('td', 'sgc'); const [code, note] = sig || [null, ''];
    const s = el('span', 'sg ' + (code || 'x'));
    s.dataset.tip = bk.short + ' · ' + label + ': ' + (code ? words[code] : 'not stated') + (note ? '. ' + note : '');
    s.setAttribute('aria-label', label + ' ' + (code ? words[code] : 'not stated'));
    td.append(s); return td;
  };
  const matrix = (box, cols, pick, words) => {
    const t = el('table', 't ol-t'); const th = el('tr'); th.append(el('th', null, 'Bank'));
    cols.forEach(([, lab, full]) => { const h = el('th', null, lab); if (full) h.dataset.tip = full; th.append(h); });
    const thead = el('thead'); thead.append(th); t.append(thead);
    const tb = el('tbody');
    for (const bk of B) { const tr = el('tr'); tr.append(nameCell(bk)); if (UN(bk)) tr.append(unrel(cols.length)); else cols.forEach(([k, lab, full]) => tr.append(dot(pick(bk)[k], bk, full || lab, words))); tb.append(tr); }
    const tf = el('tr', 'tally'); tf.append(el('td', 'nm', 'Count'));
    cols.forEach(([k, lab, full]) => {
      const c = { b: 0, n: 0, r: 0 }; const who = { b: [], n: [], r: [] };
      B.forEach((bk) => { const s = pick(bk)[k]; if (s && s[0]) { c[s[0]]++; who[s[0]].push(bk.short); } });
      const td = el('td'); td.append(el('span', 'pos', c.b), el('span', 'mut', '·' + c.n + '·'), el('span', 'neg', c.r));
      td.dataset.tip = (full || lab) + ' · ' + words.b + ' ' + c.b + (who.b.length ? ': ' + who.b.join(', ') : '') + ' · Neutral ' + c.n + (who.n.length ? ': ' + who.n.join(', ') : '') + ' · ' + words.r + ' ' + c.r + (who.r.length ? ': ' + who.r.join(', ') : '') + ' · Not stated ' + (NREL - c.b - c.n - c.r);
      tf.append(td);
    });
    tb.append(tf); t.append(tb); box.append(t);
  };

  matrix($('ol-asset'), [['eq', 'Equity', 'Equities'], ['bonds', 'Bonds', 'Bonds'], ['gold', 'Gold', 'Gold'], ['hf', 'HFs', 'Hedge funds'], ['infra', 'Infra', 'Infrastructure (listed or private)']], (b) => b.asset, WORD);
  matrix($('ol-region'), [['us', 'US', 'US equities'], ['eu', 'Europe', 'European equities'], ['jp', 'Japan', 'Japanese equities'], ['axj', 'Asia xJ', 'Asia ex-Japan equities'], ['em', 'EM', 'Emerging-market equities']], (b) => b.region, WORD);
  matrix($('ol-credit'), [['ig', 'IG', 'Investment-grade credit'], ['hy', 'HY', 'High-yield credit']], (b) => b.credit, WORD);
  matrix($('ol-themes'), [['ai', 'AI', 'AI'], ['power', 'Power', 'Power, energy and infrastructure build-out'], ['defence', 'Defence', 'Defence and reshoring'], ['health', 'Health', 'Healthcare'], ['fins', 'Banks', 'Banks and financials']], (b) => b.themes, TWORD);

  // ---------- today's levels, S&P target chart, macro table ----------
  const mid = (v) => (v[0] == null ? null : v[1] == null ? v[0] : (v[0] + v[1]) / 2);
  const fmtN = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dp = (x, d) => (d && Math.round(x * 10) !== x * 10 ? 2 : d);
  const rng = (v, d, unit) => fmtN(v[0], dp(v[0], d)) + (v[1] != null ? '–' + fmtN(v[1], dp(v[1], d)) : '') + (unit || '');
  const sgn = (x, d, unit) => (x > 0 ? '+' : x < 0 ? '−' : '') + fmtN(Math.abs(x), d) + unit;
  const mShort = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short' });
  const stat = (box, lab, val, sub, tipTxt) => { const d = el('div', 'ol-stat'); d.append(el('div', 'ol-stat-l', lab), el('div', 'ol-stat-v', val)); if (sub) d.append(el('div', 'ol-stat-s', sub)); if (tipTxt) d.dataset.tip = tipTxt; box.append(d); };
  const ixRow = IX && IX.rows && IX.rows.find((r) => r.key === 'spx');
  const PR = PO && (PO.rows || PO); const fRow = Array.isArray(PR) ? PR.find((r) => r.key === 'fed') : null;
  const MR = (MA && MA.rows) || []; const mrow = (k) => MR.find((r) => r.key === k);
  const spxNow = ixRow ? ixRow.close : null, fedNow = fRow ? fRow.rate_num : null;

  // S&P 500: today as a hero number, then each bank's target on one scale
  stat($('ol-spx-now'), 'S&P 500 today', spxNow ? fmtN(spxNow, 0) : '—', ixRow ? 'close ' + dLong(ixRow.as_of) : '', 'Latest S&P 500 close, from the Markets data');
  const tg = B.filter((b) => !UN(b) && b.kn && mid(b.kn.spx) != null).sort((a, b) => mid(b.kn.spx) - mid(a.kn.spx));
  const noT = B.filter((b) => !UN(b) && !(b.kn && mid(b.kn.spx) != null));
  if (tg.length) {
    const vals = tg.flatMap((b) => [b.kn.spx[0], b.kn.spx[1] || b.kn.spx[0]]).concat(spxNow ? [spxNow] : []);
    const lo = Math.floor((Math.min(...vals) - 150) / 500) * 500, hi = Math.ceil((Math.max(...vals) + 150) / 500) * 500;
    const X = (v) => ((v - lo) / (hi - lo)) * 100 + '%';
    const ch = el('div', 'ol-chart');
    const ax = el('div', 'ol-cr ol-ax'); ax.append(el('span')); const at = el('div', 'ol-tr');
    for (let v = lo; v <= hi; v += 500) { const t = el('span', 'ol-tick', fmtN(v / 1000, 1) + 'k'); t.style.left = X(v); at.append(t); }
    if (spxNow) { const t = el('span', 'ol-tick ol-today', 'Today'); t.style.left = X(spxNow); at.append(t); }
    ax.append(at, el('span')); ch.append(ax);
    for (const bk of tg) {
      const v = bk.kn.spx, m = mid(v), up = spxNow ? (m / spxNow - 1) * 100 : null;
      const tipTxt = bk.short + ' · S&P 500 ' + rng(v, 0) + (up != null ? ', ' + sgn(up, 1, '%') + ' from today' : '') + '. ' + v[2];
      const row = el('div', 'ol-cr'); row.dataset.tip = tipTxt;
      const tr = el('div', 'ol-tr');
      for (let g = lo; g <= hi; g += 500) { const gl = el('i', 'ol-grid'); gl.style.left = X(g); tr.append(gl); }
      if (spxNow) { const nl = el('i', 'ol-nowl'); nl.style.left = X(spxNow); tr.append(nl); }
      if (spxNow) { const st = el('i', 'ol-stem'); const a = Math.min(spxNow, m), b2 = Math.max(spxNow, m); st.style.left = X(a); st.style.width = ((b2 - a) / (hi - lo)) * 100 + '%'; tr.append(st); }
      if (v[1] != null) { const r = el('i', 'ol-rng'); r.style.left = 'calc(' + X(v[0]) + ' - 6px)'; r.style.width = 'calc(' + ((v[1] - v[0]) / (hi - lo)) * 100 + '% + 12px)'; tr.append(r); }
      else { const d = el('i', 'ol-dot'); d.style.left = X(v[0]); tr.append(d); }
      const lab = el('div', 'ol-cv'); lab.append(el('b', null, v[1] != null ? fmtN(v[0] / 1000, 1) + '–' + fmtN(v[1] / 1000, 1) + 'k' : rng(v, 0)), el('span', null, up != null ? sgn(up, 0, '%') : ''));
      const nm = el('div', 'ol-cn'); nm.append(bankBtn(bk));
      row.append(nm, tr, lab); ch.append(row);
    }
    $('ol-spx').append(ch);
  }
  const unrelNames = B.filter(UN).map((b) => b.short);
  $('ol-spx-k').textContent = (noT.length ? 'No index target: ' + noT.map((b) => b.short).join(', ') + '. ' : '') + (unrelNames.length ? 'Unreleased: ' + unrelNames.join(', ') + '. ' : '') + 'Tap a row for the bank\'s wording.';

  // US macro & Fed: today's levels, then a plain table of each bank's 2027 forecasts
  const G = MA && MA.gdp, cpi = mrow('cpi'), cpce = mrow('core_pce');
  const mn = $('ol-mac-now');
  stat(mn, 'Real GDP', G ? fmtN(G.latest, 1) + '%' : '—', G ? 'y/y, ' + G.label : 'loads with next data refresh', 'US real GDP, % change from a year earlier (FRED GDPC1)');
  stat(mn, 'Inflation', cpi ? fmtN(cpi.latest, 1) + '%' : '—', (cpi ? 'CPI ' + mShort(cpi.period) : '') + (cpce ? ' · core PCE ' + fmtN(cpce.latest, 1) + '%' : ''), 'Latest US CPI inflation and core PCE inflation, % year on year (FRED)');
  stat(mn, 'Fed funds', fRow ? fRow.rate.replace('%', '') + '%' : '—', fRow ? 'last move ' + dLong(fRow.last_move_date) : '', 'Current Fed funds target range');
  const FEDW = { hike: 'Hikes', hold: 'Hold', mixed: 'Hike, cut', cut: 'Cuts', na: '—' };
  {
    const t = el('table', 't ol-n'); const hr = el('tr');
    [['Bank'], ['GDP', 'US real GDP growth forecast for 2027'], ['Inflation', 'US inflation forecast for 2027 (core PCE, CPI or core, as each bank states it; tap a cell for which)'], ['Fed peak', 'Highest fed funds rate (upper bound) the bank expects in 2027, and the change from today\'s upper bound']].forEach(([l, tp]) => { const h = el('th', null, l); if (tp) h.dataset.tip = tp; hr.append(h); });
    const th = el('thead'); th.append(hr); t.append(th); const tb = el('tbody');
    const cell = (td, txt, tipTxt, sub) => { td.append(el('span', txt === '—' ? 'ol-na' : 'ol-big', txt)); if (sub) td.append(el('span', 'ol-sub', sub)); td.dataset.tip = tipTxt; return td; };
    for (const bk of B) {
      if (UN(bk)) continue;
      const tr = el('tr'); tr.append(nameCell(bk));
      const g = bk.mac.gdp, i = bk.mac.infl, [pk, ftip] = bk.mac.fedpk;
      tr.append(cell(el('td', 'ol-v'), mid(g) == null ? '—' : rng(g, 1, '%'), bk.short + ' · US GDP 2027: ' + g[2]));
      tr.append(cell(el('td', 'ol-v'), mid(i) == null ? '—' : rng(i, 1, '%'), bk.short + ' · US inflation: ' + i[2]));
      const bp = pk != null && fedNow ? Math.round((pk - fedNow) * 100) : null;
      tr.append(cell(el('td', 'ol-v'), pk != null ? fmtN(pk, 2) + '%' : (FEDW[bk.fed.dir] || '—'), bk.short + ' · Fed: ' + ftip, pk != null && bp != null ? (bp ? sgn(bp, 0, 'bp') : 'no change') + (bk.fed.dir === 'mixed' ? ', then cut' : '') : ''));
      tb.append(tr);
    }
    t.append(tb); $('ol-macro').append(t);
  }
  $('ol-macro-k').textContent = (unrelNames.length ? 'Unreleased banks are left out. ' : '') + '— = the outlook gives no figure. Tap any cell for the bank\'s own words.';

  // ---------- Bank by Bank ----------
  const jump = $('ol-jump');
  for (const bk of B) { const b = el('button', 'sub' + (UN(bk) ? ' ol-unb' : ''), bk.short); b.type = 'button'; b.addEventListener('click', () => goBank(bk.key)); jump.append(b); }
  const cards = $('ol-cards');
  for (const bk of B) {
    const c = el('article', 'card ol-card' + (UN(bk) ? ' ol-cun' : '')); c.id = 'ol-' + bk.key;
    const hd = el('div', 'ol-card-h'); hd.append(el('h3', null, bk.name), el('span', 'src', UN(bk) ? 'Unreleased' : (bk.date_label || dLong(bk.date)))); c.append(hd);
    if (UN(bk)) { c.append(el('p', 'k', '2027 outlook not yet released.')); cards.append(c); continue; }
    c.append(el('p', 'k', bk.title));
    const f = el('p', 'ol-focus1'); f.append(el('b', null, 'Focus: '), document.createTextNode(bk.focus)); c.append(f);
    const ul = el('ul', 'ol-bul'); bk.bullets.forEach((x) => ul.append(el('li', null, x))); c.append(ul);
    const lk = el('div', 'ol-links'); bk.links.forEach(([lab, u, kind], i) => { const a = ext(u, (kind === 'pdf' ? 'PDF: ' + lab.replace(/\s*\(PDF\)/i, '') : lab) + ' ↗'); if (i === 0) a.className = 'ol-main'; lk.append(a); }); c.append(lk);
    cards.append(c);
  }

  // ---------- Dataroom ----------
  const KIND = { pdf: 'PDF', page: 'Bank', news: 'News' };
  const docs = []; B.forEach((bk) => bk.links.forEach(([lab, u, kind]) => docs.push({ bk, lab, u, kind: kind || 'page' })));
  const sb = $('ol-src'); const flt = $('dr-filter'); let curK = 'all';
  const drawDocs = () => {
    sb.replaceChildren();
    for (const bk of B) {
      const mine = docs.filter((d) => d.bk === bk && (curK === 'all' || d.kind === curK));
      if (curK !== 'all' && !mine.length) continue;
      const row = el('div', 'dr-row'); const top = el('div', 'ol-row-top');
      const nb = bankBtn(bk, bk.name);
      top.append(nb, el('span', 'src', UN(bk) ? 'Unreleased' : (bk.date_label || dLong(bk.date)))); row.append(top);
      if (UN(bk)) { sb.append(row); continue; }
      row.append(el('div', 'k', bk.title));
      const ul = el('ul', 'ol-srcl'); mine.forEach((d) => { const li = el('li'); li.append(el('span', 'kind ' + d.kind, KIND[d.kind] || 'Bank'), ext(d.u, d.lab.replace(/\s*\(PDF\)/i, '') + ' ↗')); ul.append(li); });
      row.append(ul); sb.append(row);
    }
  };
  [['all', 'All ' + docs.length], ['pdf', 'PDF ' + docs.filter((d) => d.kind === 'pdf').length], ['page', 'Bank ' + docs.filter((d) => d.kind === 'page').length], ['news', 'News ' + docs.filter((d) => d.kind === 'news').length]].forEach(([k, lab]) => {
    const b = el('button', 'sub' + (k === curK ? ' on' : ''), lab); b.type = 'button';
    b.addEventListener('click', () => { curK = k; flt.querySelectorAll('.sub').forEach((x) => x.classList.toggle('on', x === b)); drawDocs(); }); flt.append(b);
  });
  drawDocs();
})();
