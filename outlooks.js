'use strict';
// Bank Outlooks tab: hand-researched 2027 house views (data/bank_outlooks.json). Static content, not refreshed by the data job.
(async function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, c, txt) => { const e = document.createElement(tag); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const ext = (u, txt) => { const a = el('a', null, txt); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const dLong = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const root = $('ol-root'); if (!root) return;
  let D;
  try { const r = await fetch('data/bank_outlooks.json?v=' + Date.now(), { cache: 'no-store' }); D = r.ok ? await r.json() : null; } catch (e) { D = null; }
  if (!D || !D.banks) { root.append(el('p', 'k', 'Bank outlooks could not be loaded.')); return; }
  const B = D.banks;
  const UN = (bk) => bk.status === 'unreleased';
  const NREL = B.filter((b) => !UN(b)).length;
  const unrel = (span) => { const td = el('td', 'ol-un', 'Unreleased'); if (span) td.colSpan = span; return td; };
  $('ol-dates').replaceChildren(document.createTextNode(B.length + ' banks · researched '), el('b', null, dLong(D.as_of)), document.createTextNode(' · fixed content, not auto-updated'));

  const WORD = { b: 'Bullish', n: 'Neutral', r: 'Bearish' };
  const TWORD = { b: 'Favoured', n: 'Neutral', r: 'Cautious' };
  const goBank = (k) => { const c = $('ol-' + k); if (!c) return; c.scrollIntoView({ behavior: 'smooth', block: 'start' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); };
  const dot = (sig, bank, label, words) => {
    const td = el('td', 'sgc'); const [code, note] = sig || [null, ''];
    const s = el('span', 'sg ' + (code || 'x'));
    s.dataset.tip = bank.short + ' · ' + label + ': ' + (code ? words[code] : 'not stated') + (note ? ' — ' + note : '');
    s.setAttribute('aria-label', label + ' ' + (code ? words[code] : 'not stated'));
    td.append(s); return td;
  };
  const nameCell = (bk) => { const td = el('td', 'nm ol-nm'); const b = el('button', 'ol-bank', bk.short); b.type = 'button'; b.addEventListener('click', () => goBank(bk.key)); td.append(b); return td; };
  const matrix = (box, cols, pick, words, legendFn) => {
    const t = el('table', 't ol-t'); const th = el('tr'); th.append(el('th', null, 'Bank'));
    cols.forEach(([, lab, full]) => { const h = el('th', null, lab); if (full) h.dataset.tip = full; th.append(h); });
    const thead = el('thead'); thead.append(th); t.append(thead);
    const tb = el('tbody');
    for (const bk of B) { const tr = el('tr'); tr.append(nameCell(bk)); if (UN(bk)) { tr.append(unrel(cols.length)); tb.append(tr); continue; } cols.forEach(([k, lab, full]) => tr.append(dot(pick(bk)[k], bk, full || lab, words))); tb.append(tr); }
    // tally row: how many banks are bullish / neutral / bearish on each column
    const tf = el('tr', 'tally'); tf.append(el('td', 'nm', 'Count'));
    cols.forEach(([k]) => {
      const c = { b: 0, n: 0, r: 0 }; B.forEach((bk) => { const s = pick(bk)[k]; if (s && s[0]) c[s[0]]++; });
      const td = el('td'); td.append(el('span', 'pos', c.b), el('span', 'mut', '·' + c.n + '·'), el('span', 'neg', c.r));
      td.dataset.tip = c.b + ' ' + words.b.toLowerCase() + ', ' + c.n + ' neutral, ' + c.r + ' ' + words.r.toLowerCase() + ', ' + (NREL - c.b - c.n - c.r) + ' not stated, ' + (B.length - NREL) + ' unreleased'; tf.append(td);
    });
    tb.append(tf); t.append(tb); box.append(t);
  };

  matrix($('ol-asset'), [['eq', 'Equity', 'Equities'], ['bonds', 'Bonds', 'Bonds'], ['gold', 'Gold', 'Gold'], ['hf', 'HFs', 'Hedge funds'], ['infra', 'Infra', 'Infrastructure (listed or private)']], (b) => b.asset, WORD);
  matrix($('ol-region'), [['us', 'US', 'US equities'], ['eu', 'Europe', 'European equities'], ['jp', 'Japan', 'Japanese equities'], ['axj', 'Asia xJ', 'Asia ex-Japan equities'], ['em', 'EM', 'Emerging-market equities']], (b) => b.region, WORD);
  matrix($('ol-credit'), [['ig', 'IG', 'Investment-grade credit'], ['hy', 'HY', 'High-yield credit']], (b) => b.credit, WORD);
  matrix($('ol-themes'), [['ai', 'AI', 'AI'], ['power', 'Power', 'Power, energy and infrastructure build-out'], ['defence', 'Defence', 'Defence and reshoring'], ['health', 'Health', 'Healthcare'], ['fins', 'Banks', 'Banks and financials']], (b) => b.themes, TWORD);

  // focus line per bank under the themes grid
  const fl = $('ol-focus');
  for (const bk of B) { const li = el('li'); const b = el('button', 'ol-bank', bk.short); b.type = 'button'; b.addEventListener('click', () => goBank(bk.key)); li.append(b, UN(bk) ? el('span', 'ol-un', ' Unreleased') : document.createTextNode(' ' + bk.focus)); fl.append(li); }

  // Fed path: red = hikes (hawkish), grey = hold, amber = hikes then cuts, consistent with the site's rate-signal colours
  const FED = { hike: ['Hikes', 'hawk'], hold: ['Hold', 'flat'], mixed: ['Hike, then cut', 'mix'], cut: ['Cuts', 'dove'], na: ['Not stated', 'na'] };
  const fb = $('ol-fed');
  for (const bk of B) {
    const [lab, cls] = UN(bk) ? ['Unreleased', 'na'] : (FED[bk.fed.dir] || FED.na); const row = el('div', 'ol-row');
    const top = el('div', 'ol-row-top'); const nb = el('button', 'ol-bank', bk.short); nb.type = 'button'; nb.addEventListener('click', () => goBank(bk.key));
    top.append(nb, el('span', 'fedc ' + cls, lab)); row.append(top);
    if (bk.fed.dir !== 'na') row.append(el('div', 'ol-txt', bk.fed.text)); fb.append(row);
  }
  // key numbers
  const kn = $('ol-nums'); const t = el('table', 't ol-n'); const h = el('tr'); ['Bank', 'S&P 500', 'US 10Y', 'US dollar'].forEach((x) => h.append(el('th', null, x)));
  const th2 = el('thead'); th2.append(h); t.append(th2); const tb = el('tbody');
  for (const bk of B) { const tr = el('tr'); tr.append(nameCell(bk)); if (UN(bk)) { tr.append(unrel(3)); tb.append(tr); continue; } ['spx', 'ust10', 'usd'].forEach((k) => tr.append(el('td', null, bk.nums[k] || '—'))); tb.append(tr); }
  t.append(tb); kn.append(t);
  // macro one-liners
  const mb = $('ol-macro');
  for (const bk of B) { const row = el('div', 'ol-row'); const top = el('div', 'ol-row-top'); const nb = el('button', 'ol-bank', bk.short); nb.type = 'button'; nb.addEventListener('click', () => goBank(bk.key)); top.append(nb); row.append(top, UN(bk) ? el('div', 'ol-txt ol-un', 'Unreleased') : el('div', 'ol-txt', bk.macro)); mb.append(row); }

  // sources card: every document used, tagged by type
  const KIND = { pdf: 'PDF', page: 'Bank', news: 'News' };
  const sb = $('ol-src');
  for (const bk of B) {
    const row = el('div', 'ol-row'); const top = el('div', 'ol-row-top');
    const nb = el('button', 'ol-bank', bk.name); nb.type = 'button'; nb.addEventListener('click', () => goBank(bk.key));
    top.append(nb, el('span', 'src', bk.date_label || dLong(bk.date))); row.append(top, el('div', 'k', bk.title));
    if (UN(bk)) { sb.append(row); continue; }
    const ul = el('ul', 'ol-srcl'); bk.links.forEach(([lab, u, kind]) => { const li = el('li'); li.append(el('span', 'kind ' + (kind || 'page'), KIND[kind] || 'Bank'), ext(u, lab + ' ↗')); ul.append(li); });
    row.append(ul); sb.append(row);
  }

  // bank-by-bank detail
  const cards = $('ol-cards');
  for (const bk of B) {
    const c = el('article', 'card ol-card'); c.id = 'ol-' + bk.key;
    const hd = el('div', 'ol-card-h'); hd.append(el('h3', null, bk.name), el('span', 'src', bk.date_label || dLong(bk.date))); c.append(hd);
    c.append(el('p', 'k', bk.title));
    if (UN(bk)) { cards.append(c); continue; }
    const f = el('p', 'ol-focus1'); f.append(el('b', null, 'Focus: '), document.createTextNode(bk.focus)); c.append(f);
    const ul = el('ul', 'ol-bul'); bk.bullets.forEach((x) => ul.append(el('li', null, x))); c.append(ul);
    const lk = el('div', 'ol-links'); bk.links.forEach(([lab, u, kind], i) => { const a = ext(u, (kind === 'pdf' ? 'PDF: ' : '') + lab + ' ↗'); if (i === 0) a.className = 'ol-main'; lk.append(a); }); c.append(lk);
    cards.append(c);
  }
})();
