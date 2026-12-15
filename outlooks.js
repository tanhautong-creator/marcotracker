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
  // dashboard: jump between Part 1 (positioning) and Part 2 (targets & rates)
  document.querySelectorAll('.hv-jump [data-jump]').forEach((b) => b.addEventListener('click', () => { const t = $(b.dataset.jump); if (t) { t.scrollIntoView({ block: 'start' }); scrollBy(0, -(document.querySelector('.top').offsetHeight + 8)); } }));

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

  // ---------- forecasts vs today: one dot-chart card per measure ----------
  const mid = (v) => (v[0] == null ? null : v[1] == null ? v[0] : (v[0] + v[1]) / 2);
  const fmtN = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dp = (x, d) => (d && Math.round(x * 10) !== x * 10 ? 2 : d);
  const rng = (v, d, unit) => fmtN(v[0], dp(v[0], d)) + (v[1] != null ? '–' + fmtN(v[1], dp(v[1], d)) : '') + (unit || '');
  const sgn = (x, d, unit) => (x > 0 ? '+' : x < 0 ? '−' : '') + fmtN(Math.abs(x), d) + unit;
  const mShort = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' });
  const sgtTime = (t) => new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const unrelNames = B.filter(UN).map((b) => b.short);
  const PR = PO && (PO.rows || PO); const fRow = Array.isArray(PR) ? PR.find((r) => r.key === 'fed') : null;
  const MR = (MA && MA.rows) || []; const mrow = (k) => MR.find((r) => r.key === k);

  const sparkSvg = (pts, upBad) => {
    const vs = pts.map((p) => +p[1]).filter(isFinite); if (vs.length < 2) return null;
    const W = 120, H = 40, lo = Math.min(...vs), hi = Math.max(...vs);
    const X = (i) => (i / (vs.length - 1) * (W - 4) + 2).toFixed(1), Y = (v) => (H - 3 - (v - lo) / (hi - lo || 1) * (H - 6)).toFixed(1);
    const rise = vs[vs.length - 1] >= vs[0]; const col = vs[vs.length - 1] === vs[0] ? 'var(--muted)' : (rise !== !!upBad) ? 'var(--ok)' : 'var(--bad)';
    const d = el('div', 'ol-spark');
    d.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true"><path fill="none" stroke-width="1.6" stroke-linejoin="round" style="stroke:' + col + '" d="' + vs.map((v, i) => (i ? 'L' : 'M') + X(i) + ',' + Y(v)).join('') + '"/><circle r="2.4" cx="' + X(vs.length - 1) + '" cy="' + Y(vs[vs.length - 1]) + '" style="fill:' + col + '"/></svg>';
    return d;
  };
  // tile: label, big value, sub line, optional sparkline + change
  const tile = (lab, val, sub, tipTxt, spark, chg) => {
    const d = el('div', 'ol-stat ol-hero'); const tx = el('div', 'ol-hero-t');
    tx.append(el('div', 'ol-stat-l', lab), el('div', 'ol-stat-v', val)); if (sub) tx.append(el('div', 'ol-stat-s', sub)); d.append(tx);
    if (spark) { const r = el('div', 'ol-hero-r'); r.append(spark); if (chg) r.append(chg); d.append(r); }
    if (tipTxt) d.dataset.tip = tipTxt; return d;
  };
  // generic dot chart: items [{bk, v:[lo,hi,tip], tip}] against a Today line
  const dotChart = (o) => {
    const ch = el('div', 'ol-chart');
    const num = o.items.filter((it) => !it.d); const vals = num.flatMap((it) => [it.v[0], it.v[1] != null ? it.v[1] : it.v[0]]).concat(o.now != null ? [o.now] : []);
    const lo = Math.floor((Math.min(...vals) - o.pad) / o.step) * o.step, hi = Math.ceil((Math.max(...vals) + o.pad) / o.step) * o.step;
    const P = (v) => ((v - lo) / (hi - lo)) * 100;
    const X = (v) => P(v) + '%';
    const ax = el('div', 'ol-cr ol-ax'); ax.append(el('span')); const at = el('div', 'ol-tr');
    for (let v = lo; v <= hi + 1e-9; v += o.step) { const t = el('span', 'ol-tick', o.tick(v)); t.style.left = X(v); at.append(t); }
    ax.append(at, el('div', 'ol-ch', o.valHead)); ch.append(ax);
    const body = el('div', 'ol-body');
    for (const it of o.items) {
      const row = el('div', 'ol-cr' + (it.d ? ' ol-dr' : '')); row.dataset.tip = it.tip;
      const tr = el('div', 'ol-tr');
      for (let g = lo; g <= hi + 1e-9; g += o.step) { const gl = el('i', 'ol-grid'); gl.style.left = X(g); tr.append(gl); }
      if (it.d) {
        // direction only, no figure: a hollow marker just off the Today line on the stated side
        const pn = o.now != null ? P(o.now) : 50, at = Math.max(3, Math.min(97, pn + (it.d === 'up' ? 9 : it.d === 'down' ? -9 : 0)));
        if (it.d !== 'flat') { const st = el('i', 'ol-stem ol-dstem'); st.style.left = Math.min(pn, at) + '%'; st.style.width = Math.abs(at - pn) + '%'; tr.append(st); }
        const mk = el('i', 'ol-dir', it.d === 'up' ? '›' : it.d === 'down' ? '‹' : ''); mk.style.left = at + '%'; tr.append(mk);
        const lab = el('div', 'ol-cv ol-dv'); lab.append(el('span', null, it.word));
        const nm = el('div', 'ol-cn'); nm.append(bankBtn(it.bk)); row.append(nm, tr, lab); body.append(row); continue;
      }
      const v = it.v, m = mid(v);
      if (o.now != null) { const st = el('i', 'ol-stem'); const a = Math.min(o.now, m), b2 = Math.max(o.now, m); st.style.left = X(a); st.style.width = (P(b2) - P(a)) + '%'; tr.append(st); }
      if (v[1] != null) { const r = el('i', 'ol-rng'); r.style.left = 'calc(' + X(v[0]) + ' - 6px)'; r.style.width = 'calc(' + (P(v[1]) - P(v[0])) + '% + 12px)'; tr.append(r); }
      else { const d = el('i', 'ol-dot'); d.style.left = X(v[0]); tr.append(d); }
      const lab = el('div', 'ol-cv'); lab.append(el('b', null, o.val(v)), el('span', null, o.now != null ? o.diff(m - o.now) : ''));
      const nm = el('div', 'ol-cn'); nm.append(bankBtn(it.bk));
      row.append(nm, tr, lab); body.append(row);
    }
    // the Today line runs through every row, labelled at the top
    if (o.now != null) {
      const ov = el('div', 'ol-nowov'); const ln = el('i', 'ol-nowl'); ln.style.left = X(o.now); ov.append(ln);
      const tag = el('span', 'ol-nowtag', 'Today ' + o.nowShort); tag.style.left = X(o.now); const pn = P(o.now); if (pn > 80) tag.style.transform = 'translateX(-100%)'; else if (pn < 20) tag.style.transform = 'translateX(0)'; ov.append(tag);
      body.append(ov);
    }
    ch.append(body); return ch;
  };
  // short footnote: direction-only banks, banks with no view, unreleased banks
  const footTxt = (items, noView) => {
    const dr = {}; items.filter((i) => i.d).forEach((i) => { const w = i.fw || i.word.toLowerCase(); (dr[w] = dr[w] || []).push(i.bk.short); });
    const parts = []; const d = Object.entries(dr).map(([w, n]) => n.join(', ') + ' (' + w + ')');
    if (d.length) parts.push('Direction only: ' + d.join('; ') + '.');
    const nv = B.filter((b) => !UN(b) && noView(b)).map((b) => b.short); if (nv.length) parts.push('No view: ' + nv.join(', ') + '.');
    if (unrelNames.length) parts.push('Unreleased: ' + unrelNames.join(', ') + '.');
    parts.push('Tap a row for the bank\'s wording.'); return parts.join(' ');
  };
  const card = (box, heroEls, chartOpts, foot) => {
    box.replaceChildren();
    const hs = el('div', 'ol-stats'); heroEls.forEach((h) => hs.append(h)); box.append(hs);
    if (chartOpts.items.length) box.append(dotChart(chartOpts));
    box.append(el('p', 'k', foot));
  };
  const missing = (pick, label) => { const n = B.filter((b) => !UN(b) && pick(b)).map((b) => b.short); return n.length ? label + ': ' + n.join(', ') + '. ' : ''; };
  const unrelTxt = unrelNames.length ? 'Unreleased: ' + unrelNames.join(', ') + '. ' : '';
  const sortDesc = (arr) => arr.sort((a, b) => mid(b.v) - mid(a.v));

  // S&P 500: live level (or last close) with 1Y sparkline, then each bank's target
  const drawSpx = () => {
    const S = window.MT_SPX || (IX && IX.rows && (() => { const r = IX.rows.find((x) => x.key === 'spx'); return r ? { close: r.close, as_of: r.as_of, live: null, hist: [] } : null; })());
    const now = S ? S.close : null;
    const items = sortDesc(B.filter((b) => !UN(b) && b.kn && mid(b.kn.spx) != null).map((bk) => { const v = bk.kn.spx, m = mid(v); return { bk, v, tip: bk.short + ' · S&P 500 ' + rng(v, 0) + (now ? ', ' + sgn((m / now - 1) * 100, 1, '%') + ' from today' : '') + '. ' + v[2] }; }));
    B.filter((b) => !UN(b) && b.dirs && b.dirs.spx).forEach((bk) => { const [d, t] = bk.dirs.spx; items.push({ bk, d, word: d === 'up' ? 'US OW' : d === 'down' ? 'US UW' : 'US N', fw: d === 'up' ? 'US overweight' : d === 'down' ? 'US underweight' : 'US neutral', tip: bk.short + ' · ' + t }); });
    const hist = (S && S.hist) || []; const sp = hist.length > 20 ? sparkSvg(hist.slice(-260)) : null;
    let chg = null; if (sp && hist.length) { const c = (now / hist[Math.max(0, hist.length - 260)][1] - 1) * 100; chg = el('span', 'ol-hero-c ' + (c >= 0 ? 'pos' : 'neg'), sgn(c, 1, '%') + ' 1Y'); }
    const sub = S ? (S.live ? 'live · ' + sgtTime(S.live) + ' SGT' : 'close ' + dLong(S.as_of)) : '';
    card($('oc-spx'), [tile('S&P 500 today', now ? fmtN(now, 0) : '—', sub, S && S.live ? 'Live quote, delayed up to 15 minutes' : 'Latest close; live quotes could not load on this network', sp, chg)],
      { items, now, nowShort: now ? fmtN(now, 0) : '', step: 500, pad: 150, tick: (v) => fmtN(v / 1000, 1) + 'k', valHead: 'Target',
        val: (v) => (v[1] != null ? fmtN(v[0] / 1000, 1) + '–' + fmtN(v[1] / 1000, 1) + 'k' : fmtN(v[0], 0)), diff: (d) => sgn((d / now) * 100, 0, '%') },
      footTxt(items, (b) => !(b.kn && mid(b.kn.spx) != null) && !(b.dirs && b.dirs.spx)));
  };
  drawSpx(); addEventListener('mt-spx', drawSpx);

  // Fed funds: today's upper bound vs each bank's 2027 peak
  {
    const now = fRow ? fRow.rate_num : null;
    const items = sortDesc(B.filter((b) => !UN(b) && b.mac.fedpk[0] != null).map((bk) => { const pk = bk.mac.fedpk[0]; return { bk, v: [pk, null], tip: bk.short + ' · Fed: ' + bk.mac.fedpk[1] }; }));
    B.filter((b) => !UN(b) && b.mac.fedpk[0] == null && b.fed.dir !== 'na').forEach((bk) => items.push({ bk, d: bk.fed.dir === 'hike' ? 'up' : bk.fed.dir === 'cut' ? 'down' : 'flat', word: bk.fed.dir === 'hike' ? 'Hikes' : bk.fed.dir === 'cut' ? 'Cuts' : 'Hold', tip: bk.short + ' · Fed: ' + bk.mac.fedpk[1] }));
    const fh = (MA && MA.fed_hist) || [];
    card($('oc-fed'), [tile('Fed funds today', fRow ? fRow.rate.replace('%', '') + '%' : '—', fRow ? 'last move ' + fRow.last_move + ', ' + dLong(fRow.last_move_date) : '', 'Current Fed funds target range, from the latest FOMC statement. Sparkline: upper bound, last 2 years', fh.length > 3 ? sparkSvg(fh, true) : null, fh.length > 3 ? el('span', 'ol-hero-c mut', '2Y') : null)],
      { items, now, nowShort: now != null ? fmtN(now, 2) + '%' : '', step: 0.25, pad: 0.1, tick: (v) => fmtN(v, 2), valHead: 'Peak',
        val: (v) => fmtN(v[0], 2) + '%', diff: (d) => { const bp = Math.round(d * 100); return bp ? sgn(bp, 0, 'bp') : 'no change'; } },
      footTxt(items, (b) => b.mac.fedpk[0] == null && b.fed.dir === 'na'));
  }
  // US real GDP growth
  {
    const G = MA && MA.gdp; const now = G ? G.latest : null;
    const items = sortDesc(B.filter((b) => !UN(b) && mid(b.mac.gdp) != null).map((bk) => ({ bk, v: bk.mac.gdp, tip: bk.short + ' · US GDP 2027: ' + bk.mac.gdp[2] })));
    card($('oc-gdp'), [tile('Real GDP today', G ? fmtN(G.latest, 1) + '%' : '—', G ? 'y/y, ' + G.label + (MA.updated ? ' · checked ' + dLong(MA.updated.slice(0, 10)) : '') : 'not loaded', 'US real GDP, % change from a year earlier (FRED GDPC1). Sparkline: last 4 years, quarterly', G && G.hist && G.hist.length > 3 ? sparkSvg(G.hist) : null, G && G.hist && G.hist.length > 3 ? el('span', 'ol-hero-c mut', '4Y') : null)],
      { items, now, nowShort: now != null ? fmtN(now, 1) + '%' : '', step: 0.5, pad: 0.15, tick: (v) => fmtN(v, 1) + '%', valHead: '2027',
        val: (v) => rng(v, 1, '%'), diff: (d) => (Math.abs(d) < 0.05 ? '= today' : sgn(Math.round(d * 10) / 10, 1, 'pt')) },
      footTxt(items, (b) => mid(b.mac.gdp) == null && !(b.dirs && b.dirs.gdp)));
  }
  // US inflation
  {
    const cpi = mrow('cpi'), cpce = mrow('core_pce'); const now = cpi ? cpi.latest : null;
    const items = sortDesc(B.filter((b) => !UN(b) && mid(b.mac.infl) != null).map((bk) => ({ bk, v: bk.mac.infl, tip: bk.short + ' · US inflation: ' + bk.mac.infl[2] })));
    B.filter((b) => !UN(b) && b.dirs && b.dirs.infl).forEach((bk) => { const [d, t] = bk.dirs.infl; items.push({ bk, d, word: d === 'up' ? 'Higher' : d === 'down' ? 'Lower' : 'Similar', tip: bk.short + ' · US inflation: ' + t }); });
    card($('oc-infl'), [tile('CPI today', cpi ? fmtN(cpi.latest, 1) + '%' : '—', cpi ? 'y/y, ' + mShort(cpi.period) : '', 'US CPI inflation, % year on year (FRED). Sparkline: last 3 years', cpi && cpi.hist ? sparkSvg(cpi.hist, true) : null, cpi && cpi.hist ? el('span', 'ol-hero-c mut', '3Y') : null),
      tile('Core PCE today', cpce ? fmtN(cpce.latest, 1) + '%' : '—', cpce ? 'y/y, ' + mShort(cpce.period) : '', 'US core PCE inflation, the Fed\'s preferred gauge, % year on year (FRED). Sparkline: last 3 years', cpce && cpce.hist ? sparkSvg(cpce.hist, true) : null, cpce && cpce.hist ? el('span', 'ol-hero-c mut', '3Y') : null)],
      { items, now, nowShort: now != null ? 'CPI ' + fmtN(now, 1) + '%' : '', step: 0.5, pad: 0.15, tick: (v) => fmtN(v, 1) + '%', valHead: '2027',
        val: (v) => rng(v, 1, '%'), diff: (d) => (Math.abs(d) < 0.05 ? '= today' : sgn(Math.round(d * 10) / 10, 1, 'pt')) },
      footTxt(items, (b) => mid(b.mac.infl) == null && !(b.dirs && b.dirs.infl)));
  }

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
