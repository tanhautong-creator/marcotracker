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
  const [D, IX, YL, PO] = await Promise.all([getJ('data/bank_outlooks.json'), getJ('data/indexes.json'), getJ('data/yields.json'), getJ('data/policy.json')]);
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

  // ---------- heatmapped number tables ----------
  const mid = (v) => (v[0] == null ? null : v[1] == null ? v[0] : (v[0] + v[1]) / 2);
  const fmtN = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dp = (x, d) => (d && Math.round(x * 10) !== x * 10 ? 2 : d);
  const rng = (v, d, unit) => fmtN(v[0], dp(v[0], d)) + (v[1] != null ? '–' + fmtN(v[1], dp(v[1], d)) : '') + (unit || '');
  // good = green tint, bad = red tint; intensity scales with |score| up to full at 1
  const heat = (td, score) => { if (score == null || !isFinite(score)) return; const a = Math.min(1, Math.abs(score)); if (a < 0.04) return; td.classList.add(score > 0 ? 'good' : 'bad'); td.style.setProperty('--a', Math.round(8 + a * 22) + '%'); };
  const numTable = (box, cols) => {
    const t = el('table', 't ol-n'); const hr = el('tr'); hr.append(el('th', null, 'Bank'));
    cols.forEach((c) => { const h = el('th'); h.append(el('div', null, c.lab)); if (c.now) h.append(el('div', 'ol-now', c.now)); if (c.tip) h.dataset.tip = c.tip; hr.append(h); });
    const th = el('thead'); th.append(hr); t.append(th); const tb = el('tbody');
    for (const bk of B) {
      const tr = el('tr'); tr.append(nameCell(bk));
      if (UN(bk)) { tr.append(unrel(cols.length)); tb.append(tr); continue; }
      cols.forEach((c) => { const td = el('td', 'ol-v'); c.cell(bk, td); tr.append(td); });
      tb.append(tr);
    }
    t.append(tb); box.append(t);
  };
  const ixRow = IX && IX.rows && IX.rows.find((r) => r.key === 'spx');
  const yRow = YL && YL.rows && YL.rows.find((r) => r.key === 'ust10');
  const fRow = PO && (PO.rows || PO).find && (PO.rows || PO).find((r) => r.key === 'fed');
  const spxNow = ixRow ? ixRow.close : null, ustNow = yRow ? yRow.yld : null, fedNow = fRow ? fRow.rate_num : null;
  const fill = (td, v, txt, sub, tip) => { td.append(el('span', 'ol-big', txt)); if (sub) td.append(el('span', 'ol-sub', sub)); td.dataset.tip = tip; };
  const blank = (td, bk, what, tip) => { td.append(el('span', 'ol-na', '—')); td.dataset.tip = bk.short + ' · ' + what + ': ' + (tip || 'not stated'); };

  numTable($('ol-nums'), [
    { lab: 'S&P 500', now: spxNow ? 'now ' + fmtN(spxNow, 0) : '', tip: 'End-2027 S&P 500 target and the move from today\'s close' + (ixRow ? ' (' + dLong(ixRow.as_of) + ')' : ''),
      cell: (bk, td) => { const v = bk.kn.spx, m = mid(v); if (m == null) return blank(td, bk, 'S&P 500', v[2]);
        const ch = spxNow ? (m / spxNow - 1) * 100 : null;
        fill(td, v, rng(v, 0), ch != null ? (ch >= 0 ? '+' : '−') + fmtN(Math.abs(ch), 0) + '%' : '', bk.short + ' · S&P 500 ' + rng(v, 0) + (ch != null ? ', ' + (ch >= 0 ? '+' : '−') + fmtN(Math.abs(ch), 1) + '% from ' + fmtN(spxNow, 0) : '') + '. ' + v[2]);
        heat(td, ch != null ? ch / 25 : null); } },
    { lab: 'US 10Y', now: ustNow ? 'now ' + fmtN(ustNow, 2) + '%' : '', tip: 'End-2027 10-year Treasury yield forecast and the change from today, in basis points. Green = yields falling (bond prices up)',
      cell: (bk, td) => { const v = bk.kn.ust10, m = mid(v); if (m == null) return blank(td, bk, 'US 10Y', v[2]);
        const bp = ustNow ? Math.round((m - ustNow) * 100) : null;
        fill(td, v, rng(v, 2, '%'), bp != null ? (bp > 0 ? '+' : bp < 0 ? '−' : '') + Math.abs(bp) + 'bp' : '', bk.short + ' · US 10Y ' + rng(v, 2, '%') + (bp != null ? ', ' + (bp > 0 ? '+' : bp < 0 ? '−' : '') + Math.abs(bp) + 'bp from ' + fmtN(ustNow, 2) + '%' : '') + '. ' + v[2]);
        if (v[3] === 'h') td.classList.add('ol-h');
        heat(td, bp != null ? -bp / 60 : null); } },
  ]);
  $('ol-nums-k').textContent = 'Tinted by the implied move from today: green = more upside for stocks or a bigger fall in yields. Tap a cell for the bank\'s wording.';

  const FEDW = { hike: 'Hikes', hold: 'Hold', mixed: 'Hike, cut', cut: 'Cuts', na: '—' };
  numTable($('ol-macro'), [
    { lab: 'GDP', tip: 'US real GDP growth forecast for 2027. Greener = stronger growth',
      cell: (bk, td) => { const v = bk.mac.gdp, m = mid(v); if (m == null) return blank(td, bk, 'US GDP 2027', v[2]); fill(td, v, rng(v, 1, '%'), '', bk.short + ' · US GDP 2027: ' + v[2]); heat(td, (m - 2.0) / 0.5); } },
    { lab: 'Inflation', tip: 'US inflation forecast for 2027 (core PCE, CPI or core, as each bank states it; tap for which). Redder = hotter',
      cell: (bk, td) => { const v = bk.mac.infl, m = mid(v); if (m == null) return blank(td, bk, 'US inflation', v[2]); fill(td, v, rng(v, 1, '%'), '', bk.short + ' · US inflation: ' + v[2]); heat(td, -(m - 2.0) / 1.2); } },
    { lab: 'Fed peak', now: fedNow ? 'now ' + fmtN(fedNow, 2) + '%' : '', tip: 'Highest fed funds rate (upper bound) the bank expects in 2027, and the hikes that implies from today. Redder = more hawkish',
      cell: (bk, td) => { const [pk, tip] = bk.mac.fedpk; const dir = bk.fed.dir;
        if (pk == null) { td.append(el('span', 'ol-word', FEDW[dir] || '—')); td.dataset.tip = bk.short + ' · Fed: ' + tip; if (dir === 'hike') heat(td, -0.25); return; }
        const bp = fedNow ? Math.round((pk - fedNow) * 100) : null;
        fill(td, null, fmtN(pk, 2) + '%', bp != null ? (bp > 0 ? '+' + bp + 'bp' : bp < 0 ? '−' + Math.abs(bp) + 'bp' : 'hold') : '', bk.short + ' · Fed: ' + tip);
        if (dir === 'mixed') td.append(el('span', 'ol-sub', 'then cut'));
        heat(td, bp != null ? -bp / 100 : null); } },
  ]);
  $('ol-macro-k').textContent = 'Blank = the outlook gives no figure. Tap any cell for the bank\'s own words.';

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
