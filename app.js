'use strict';
(async function () {
  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const el = (tag, c, txt) => { const e = document.createElement(tag); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const T = (s) => document.createTextNode(s);
  const link = (u, txt) => { if (/^https?:\/\//.test(u || '')) { const a = el('a', null, txt); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; } return T(txt); };
  const isnum = (v) => v != null && v !== '' && !isNaN(v);
  const pct = (v) => !isnum(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
  const pc = (v, d = 2) => !isnum(v) ? '—' : (+v).toFixed(d) + '%';
  const sbp = (v) => !isnum(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v) + 'bp';
  const num = (v) => !isnum(v) ? '—' : (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pd = (s) => new Date(s + 'T00:00:00Z');
  const fmt = (s, o) => s ? pd(s).toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC' }, o)) : '';
  const dShort = (s) => fmt(s, { day: 'numeric', month: 'short' });
  const dLong = (s) => fmt(s, { day: 'numeric', month: 'short', year: 'numeric' });
  const dDay = (s) => fmt(s, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const sgt = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Singapore', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) + ' SGT';
  const ago = (iso) => { const h = (Date.now() - new Date(iso)) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + 'm ago' : h < 48 ? Math.round(h) + 'h ago' : Math.round(h / 24) + 'd ago'; };
  const ord = (pv) => pv + ((pv % 100 >= 11 && pv % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[pv % 10] || 'th'));
  const shade = (td, v, cap, goodWhenUp) => {
    if (!isnum(v) || v === 0) return;
    td.classList.add((v > 0) === goodWhenUp ? 'good' : 'bad');
    td.style.setProperty('--a', Math.min(22, Math.abs(v) / cap * 22).toFixed(1) + '%');
  };
  const GROUPS = ['Americas', 'Asia', 'Europe', 'Emerging markets'];
  const median = (a) => { const s = a.filter(isnum).map(Number).sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

  // tap-or-hover tooltip for anything with data-tip
  const pop = el('div', 'tip-pop'); pop.hidden = true; document.body.append(pop);
  const showTip = (t, x, y) => { pop.textContent = t; pop.hidden = false; const w = pop.offsetWidth; pop.style.left = Math.min(Math.max(6, x - w / 2), innerWidth - w - 6) + 'px'; pop.style.top = Math.max(6, y - pop.offsetHeight - 10) + 'px'; };
  document.addEventListener('pointerover', (e) => { const t = e.target.closest('[data-tip]'); if (t && e.pointerType === 'mouse') { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.top); } });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && e.target.closest('[data-tip]')) pop.hidden = true; });
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.top); } else pop.hidden = true; });
  addEventListener('scroll', () => { pop.hidden = true; }, { passive: true });
  const tip = (e, t) => { if (t) e.dataset.tip = t; return e; };

  // ---------- tabs ----------
  const TABS = ['overview', 'indexes', 'drivers', 'rates'];
  const charts = [];
  const show = (t) => {
    if (!TABS.includes(t)) t = 'overview';
    document.querySelectorAll('.mt-panel').forEach((p) => { p.hidden = p.id !== t; });
    document.querySelectorAll('.mt-tab').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    if (t === 'rates' || t === 'overview') charts.forEach((f) => f());
  };
  const go = (t) => { show(t); history.replaceState(null, '', '#' + t); };
  document.querySelectorAll('.mt-tab').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => { go(b.dataset.goto); scrollTo(0, 0); }));
  show(location.hash.slice(1));

  // ---------- load ----------
  const v = Date.now();
  const files = ['indexes', 'drivers', 'drivers_note', 'headlines', 'policy', 'outlook', 'yields', 'spreads', 'spread_hist', 'ust_hist', 'baa_hist', 'status'];
  const D = {};
  await Promise.all(files.map(async (f) => {
    try { const r = await fetch('data/' + f + '.json?v=' + v, { cache: 'no-store' }); D[f] = r.ok ? await r.json() : null; } catch (e) { D[f] = null; }
  }));
  const rows = (f) => (D[f] && (Array.isArray(D[f]) ? D[f] : D[f].rows)) || [];
  const IDX = rows('indexes').slice().sort((a, b) => a.order - b.order);
  const NEWS = (D.headlines && D.headlines.items) || {};
  const DRV = new Map(rows('drivers').map((r) => [r.key, r]));
  const NOTE = D.drivers_note || {};

  // returns
  const P = ['1d', '1w', '1m', '3m', '6m', 'ytd'];
  const RET = new Map(IDX.map((r) => { const o = {}; for (const p of P) { const b = +r['base_' + p]; o[p] = b ? Math.round((r.close / b - 1) * 10000) / 100 : null; } return [r.key, o]; }));
  const latest = IDX.reduce((m, r) => r.as_of > m ? r.as_of : m, '');

  // ---------- status line ----------
  (() => {
    const s = D.status, st = $('status'); st.replaceChildren();
    const when = (s && s.run_at) || (D.indexes && D.indexes.updated);
    st.append(T('Data refreshed ' + (when ? sgt(when) + ' (' + ago(when) + ')' : '—') + ' · latest index close ' + (latest ? dDay(latest) : '—')));
    const bad = s && s.failed && s.failed.length ? s.failed : [];
    if (bad.length) {
      const det = el('details'); det.append(el('summary', null, bad.length + ' source' + (bad.length > 1 ? 's' : '') + ' failed; older figures kept'));
      const ul = el('ul'); bad.forEach((k) => ul.append(el('li', null, k + ': ' + s.sources[k].detail))); det.append(ul); st.append(det);
    }
  })();

  // ---------- OVERVIEW ----------
  (() => {
    const rs = IDX.filter((r) => r.key !== 'eem' && isnum(RET.get(r.key)['1d'])).sort((a, b) => RET.get(b.key)['1d'] - RET.get(a.key)['1d']);
    const S = new Map(rows('spreads').map((r) => [r.key, r]));
    const hy = S.get('hy');
    const L = $('ov-lede');
    if (rs.length) {
      const best = rs[0], worst = rs[rs.length - 1], up = rs.filter((r) => RET.get(r.key)['1d'] > 0).length;
      L.replaceChildren(T('On each index\'s latest close (the newest is ' + dDay(latest) + '), ' + up + ' of ' + rs.length + ' rose. ' + best.index + ' did best at '), el('b', null, pct(RET.get(best.key)['1d'])),
        T(' and ' + worst.index + ' worst at '), el('b', null, pct(RET.get(worst.key)['1d'])), T('.'));
      if (hy) L.append(T(' The US high-yield spread is '), el('b', null, pc(hy.oas)), T(', '), el('b', null, sbp(Math.round((hy.oas - hy.base_1w) * 100))), T(' on the week.'));
    }
    const tb = $('ov-eq');
    for (const g of GROUPS) {
      const gr = IDX.filter((r) => r.group === g); if (!gr.length) continue;
      const h = tb.insertRow(); h.className = 'grp'; const hc = h.insertCell(); hc.colSpan = 5; hc.textContent = g;
      for (const r of gr) {
        const tr = tb.insertRow();
        const n = tr.insertCell(); n.className = 'nm'; n.append(T(r.index));
        if (r.stale) n.append(el('span', 'stale-tag', 'stale'));
        n.append(el('small', null, num(r.close) + ' · ' + dShort(r.as_of)));
        [['1d', 3], ['1w', 3], ['1m', 10], ['ytd', 25]].forEach(([p, cap]) => {
          const val = RET.get(r.key)[p]; const td = tr.insertCell(); td.textContent = pct(val); shade(td, val, cap, true);
          tip(td, r['base_' + p + '_date'] && 'vs ' + num(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
        });
      }
    }
    const cr = $('ov-cr'); let grp = null; let asof = '';
    for (const r of rows('spreads').filter((x) => ['hy', 'bb', 'ccc', 'ig', 'bbb'].includes(x.key)).sort((a, b) => a.order - b.order)) {
      if (r.group !== grp) { grp = r.group; const g = cr.insertRow(); g.className = 'grp'; const gc = g.insertCell(); gc.colSpan = 6; gc.textContent = grp; }
      if (r.as_of > asof) asof = r.as_of;
      const tr = cr.insertRow();
      const nm = tr.insertCell(); nm.className = 'nm'; nm.textContent = r.name.replace(/^US /, ''); if (r.stale) nm.append(el('span', 'stale-tag', 'stale'));
      const s = tr.insertCell(); s.className = 'big'; s.textContent = pc(r.oas);
      [['1w', 30, ''], ['1m', 60, ''], ['1y', 150, 'hide-sm']].forEach(([p, cap, hc]) => {
        const c = isnum(r['base_' + p]) ? Math.round((r.oas - r['base_' + p]) * 100) : null;
        const td = tr.insertCell(); if (hc) td.classList.add(hc); td.textContent = sbp(c); shade(td, c, cap, false);
        tip(td, 'vs ' + pc(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
      });
      tip(tr.insertCell(), 'Share of daily closes since ' + dLong(r.window_start) + ' below today').textContent = ord(+r.win_pctile);
    }
    $('ov-cr-asof').textContent = asof ? 'As of ' + dDay(asof) + ' (FRED publishes ICE BofA data with a one-day lag). Percentile = where today sits among daily closes since ' + dLong((S.get('hy') || {}).window_start) + '. Source: FRED.' : '—';

    const ul = $('ov-moves');
    const big = IDX.filter((r) => { const x = RET.get(r.key); return Math.abs(x['1d'] || 0) >= 1 || Math.abs(x['1w'] || 0) >= 2; })
      .sort((a, b) => Math.abs(RET.get(b.key)['1d'] || 0) - Math.abs(RET.get(a.key)['1d'] || 0));
    if (!big.length) ul.append(el('li', 'src', 'No index moved 1% on the day or 2% on the week.'));
    for (const r of big) {
      const li = el('li'); const top = el('div', 'ov-mv-top'); top.append(el('strong', null, r.index));
      for (const [l, p] of [['1D', '1d'], ['1W', '1w']]) { const x = RET.get(r.key)[p]; const s = el('span', 'pill'); s.append(el('small', null, l), el('span', x > 0 ? 'pos' : x < 0 ? 'neg' : '', pct(x))); top.append(s); }
      li.append(top); li.append(headlineList(NEWS[r.key], 2)); ul.append(li);
    }
  })();

  function headlineList(items, n) {
    const ul = el('ul', 'hl-list');
    if (!items || !items.length) { ul.append(el('li', 'src', 'No headlines found in the last 3 days.')); return ul; }
    for (const h of items.slice(0, n)) {
      const li = el('li'); li.append(link(h.url, h.title), T(' '), el('span', 'src', '· ' + (h.source || 'unknown source') + ', ' + ago(h.published))); ul.append(li);
    }
    return ul;
  }

  // ---------- INDEX TRACKER ----------
  (() => {
    const tb = $('idx-rows');
    for (const g of GROUPS) {
      const gr = IDX.filter((r) => r.group === g); if (!gr.length) continue;
      const h = tb.insertRow(); h.className = 'grp'; const hc = h.insertCell(); hc.colSpan = 9; hc.textContent = g;
      for (const r of gr) {
        const tr = tb.insertRow();
        const n = tr.insertCell(); n.className = 'nm'; n.append(T(r.index)); if (r.stale) n.append(el('span', 'stale-tag', 'stale'));
        n.append(el('small', null, r.market + ' · ' + r.currency + ' · ' + r.feed));
        tr.insertCell().textContent = num(r.close);
        const d = tr.insertCell(); d.className = 'dt' + (r.as_of < latest ? ' old' : ''); d.textContent = dShort(r.as_of); tip(d, 'Close on ' + dDay(r.as_of));
        P.forEach((p, i) => {
          const val = RET.get(r.key)[p]; const td = tr.insertCell(); if (!i) td.classList.add('sep');
          td.textContent = pct(val); shade(td, val, i < 2 ? 3 : i < 4 ? 10 : 25, true);
          tip(td, r['base_' + p + '_date'] && 'vs ' + num(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
        });
      }
    }
    const by = (p) => IDX.filter((r) => r.key !== 'eem' && isnum(RET.get(r.key)[p])).sort((a, b) => RET.get(b.key)[p] - RET.get(a.key)[p]);
    const y = by('ytd'), m = by('1m');
    if (y.length) {
      const b = (r, p) => el('b', null, pct(RET.get(r.key)[p]));
      $('idx-lede').replaceChildren(T(y[0].index + ' leads this year at '), b(y[0], 'ytd'), T(', while ' + y[y.length - 1].index + ' trails at '), b(y[y.length - 1], 'ytd'),
        T('. Over the past month ' + m[0].index + ' did best ('), b(m[0], '1m'), T(') and ' + m[m.length - 1].index + ' worst ('), b(m[m.length - 1], '1m'), T(').'));
    }
  })();

  // ---------- DRIVERS ----------
  (() => {
    const asof = (D.drivers && D.drivers.asof) || NOTE.figures_asof;
    $('dv-asof').textContent = asof ? dDay(asof) : '—';
    $('dv-res').textContent = NOTE.researched ? dLong(NOTE.researched) : '—';
    $('dv-headline').textContent = NOTE.headline || '—';
    $('dv-lede').textContent = NOTE.lede || '';
    if (asof && latest > asof) {
      const s = $('dv-stale'); s.hidden = false;
      s.textContent = 'This written note covers the market to ' + dDay(asof) + '. Index figures and the "Latest headlines" on each card are newer (to ' + dDay(latest) + ').';
    }
    for (const r of NOTE.backdrop || []) {
      const d = el('div', 'dv-bd'); d.append(el('b', null, r.title), T(r.text + ' '));
      const s = el('span', 'src'); (r.sources || []).forEach((x, i) => { if (i) s.append(T(' · ')); s.append(link(x.url, x.label)); });
      d.append(s); $('dv-backdrop').append(d);
    }
    // chart
    const box = $('dv-chart');
    const all = IDX.flatMap((r) => ['1w', '1m', 'ytd'].map((p) => RET.get(r.key)[p])).filter(isnum);
    if (all.length) {
      const lo = Math.min(-5, Math.floor(Math.min(...all) / 5) * 5 - 1), hi = Math.max(5, Math.ceil(Math.max(...all) / 5) * 5 + 1);
      const x = (val) => ((val - lo) / (hi - lo) * 100).toFixed(2) + '%';
      for (const r of IDX) {
        const R = RET.get(r.key); const vals = [R['1w'], R['1m'], R.ytd];
        const row = el('div', 'dv-row'); const nm = el('div', 'nm', r.index.replace(' (EEM ETF)', ' (EEM)')); row.append(nm);
        const tr = el('div', 'dv-track'); const z = el('div', 'zero'); z.style.left = x(0); tr.append(z);
        const ok = vals.filter(isnum);
        if (ok.length) { const sp = el('div', 'span'); sp.style.left = x(Math.min(...ok)); sp.style.width = 'calc(' + x(Math.max(...ok)) + ' - ' + x(Math.min(...ok)) + ')'; tr.append(sp); }
        [['var(--cw)', R['1w'], '1W'], ['var(--c0)', R['1m'], '1M'], ['var(--c1)', R.ytd, 'YTD']].forEach(([c, val, l]) => {
          if (!isnum(val)) return; const dot = el('span', 'dv-dot'); dot.style.left = x(val); dot.style.background = c; tip(dot, r.index + ' ' + l + ' ' + pct(val)); tr.append(dot);
        });
        row.append(tr); box.append(row);
      }
      const ax = el('div', 'dv-axis'); ax.append(el('span')); const tk = el('div', 'ticks');
      const step = (hi - lo) > 60 || ((hi - lo) > 30 && box.clientWidth < 600) ? 10 : 5;
      for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) { const s = el('span', null, (t > 0 ? '+' : '') + t + '%'); s.style.left = x(t); tk.append(s); }
      ax.append(tk); box.append(ax);
    }
    // cards
    const wrap = $('dv-cards');
    for (const g of GROUPS) {
      const gr = IDX.filter((r) => r.group === g); if (!gr.length) continue;
      const sec = el('section', 'dv-region'); sec.append(el('h2', null, g)); const cards = el('div', 'dv-cards');
      for (const r of gr) {
        const c = el('article', 'dv-card'); const top = el('div', 'dv-top'); top.append(el('h3', null, r.index));
        top.append(el('span', 'dv-close', 'Close ' + (r.currency === 'USD' && r.key === 'eem' ? '$' : '') + num(r.close) + ' · ' + dShort(r.as_of))); c.append(top);
        const chips = el('div', 'dv-chips');
        for (const [l, p] of [['1D', '1d'], ['1W', '1w'], ['1M', '1m'], ['YTD', 'ytd']]) { const val = RET.get(r.key)[p]; const ch = el('span', 'pill'); ch.append(el('small', null, l), el('span', val > 0 ? 'pos' : val < 0 ? 'neg' : '', pct(val))); chips.append(ch); }
        c.append(chips);
        c.append(el('div', 'dv-sec', 'Latest headlines (automatic)')); c.append(headlineList(NEWS[r.key], 3));
        const d = DRV.get(r.key);
        if (d) {
          c.append(el('div', 'dv-sec', 'Written drivers · as of ' + dShort(asof)));
          c.append(el('p', null, d.what));
          const ul = el('ul');
          for (const w of d.why || []) {
            const li = el('li'); li.append(T(w.text + ' '));
            if (w.unverified) li.append(el('span', 'dv-flag', 'unverified'), T(' '));
            const s = el('span', 'src'); s.append(T('('), link(w.url, w.source), T(')')); li.append(s); ul.append(li);
          }
          if (d.yflag) { const li = el('li', 'src'); li.append(T(d.yflag + ' '), el('span', 'dv-flag', 'unverified')); ul.append(li); }
          c.append(ul);
        }
        cards.append(c);
      }
      sec.append(cards); wrap.append(sec);
    }
  })();

  // ---------- RATES ----------
  const reviewed = (f) => { const m = (D[f] && D[f].meta) || []; const b = m.find((x) => x.label === 'Built' || x.label === 'Reviewed'); return b ? b.value.replace(' by Claude', '') : ''; };
  $('policy-rev').textContent = reviewed('policy') ? 'Typed from each bank\'s own release; last reviewed ' + dLong(reviewed('policy').slice(0, 10)) + '.' : '';
  $('outlook-rev').textContent = reviewed('outlook') ? 'Last reviewed ' + dLong(reviewed('outlook').slice(0, 10)) + '.' : '';
  const srcLine = (text, url, asof) => { const s = el('span', 'rb-src'); s.append(T('Source: '), link(url, text)); if (asof) s.append(T(' · as of ' + dLong(asof))); return s; };
  (() => {
    const box = $('policy-rows');
    for (const r of rows('policy').sort((a, b) => a.order - b.order)) {
      const it = el('div', 'rb-item'); const top = el('div', 'rb-item-top');
      const a = el('div'); a.append(el('div', 'rb-exp', r.bank), el('small', null, r.econ + ' · ' + r.instrument));
      const b = el('div', 'rb-val'); b.append(el('b', null, r.rate), el('small', null, r.last_move + (r.last_move_date ? ', ' + dLong(r.last_move_date) : '')));
      top.append(a, b); it.append(top);
      const d = el('div', 'rb-body'); d.append(el('b', null, r.last_decision + ' · ' + dLong(r.last_decision_date) + '. '), T(r.headline), srcLine(r.source, r.url));
      it.append(d); box.append(it);
    }
  })();
  (() => {
    const box = $('outlook-rows'); const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const rs = rows('outlook').slice().sort((a, b) => (a.date || a.key.slice(-7) + '-31').localeCompare(b.date || b.key.slice(-7) + '-31'));
    for (const r of rs) {
      const it = el('div', 'rb-item'); const top = el('div', 'rb-item-top');
      const a = el('div'); a.append(el('div', 'rb-exp', r.bank), el('small', null, r.event));
      const dt = el('div', 'rb-val rb-date');
      if (r.date) {
        const days = Math.round((pd(r.date) - today) / 864e5);
        if (days < 0) it.classList.add('past');
        dt.append(el('b', null, (r.start && r.start !== r.date ? fmt(r.start, { day: 'numeric' }) + '–' : '') + dShort(r.date) + ' ' + r.date.slice(0, 4)));
        dt.append(el('small', null, days > 0 ? 'in ' + days + (days === 1 ? ' day' : ' days') : days === 0 ? 'today' : 'past · see panel 1'));
      } else { dt.append(el('b', null, 'TBC'), el('small', null, 'date not confirmed')); }
      top.append(a, dt); it.append(top);
      const c = el('div', 'rb-body');
      const ex = el('div'); ex.append(el('span', 'chip' + (r.basis === 'Market pricing' ? ' mkt' : r.basis === 'Press report' ? ' press' : ''), r.basis), el('span', 'rb-exp', r.expects)); c.append(ex);
      if (r.detail) c.append(el('div', null, r.detail));
      if (r.why && r.why !== '—') { const w = el('div'); w.append(el('b', null, 'Why: '), T(r.why)); c.append(w); }
      if (r.exp_source) c.append(srcLine(r.exp_source, r.exp_url, r.exp_asof));
      c.append(el('small', 'rb-src', 'Date: ' + r.date_source));
      it.append(c); box.append(it);
    }
  })();
  const bpc = (a, b) => isnum(a) && isnum(b) ? Math.round((a - b) * 100) : null;
  (() => {
    const tb = $('yield-rows'); let grp = null;
    for (const r of rows('yields').sort((a, b) => a.order - b.order)) {
      if (r.market !== grp) { grp = r.market; const g = tb.insertRow(); g.className = 'grp'; const gc = g.insertCell(); gc.colSpan = 6; gc.append(T(r.market + ' · '), link(r.url, r.source)); if (r.note) gc.append(el('small', null, r.note)); }
      const tr = tb.insertRow();
      const a = tr.insertCell(); a.className = 'nm'; a.textContent = r.market + ' ' + r.tenor; if (r.stale) a.append(el('span', 'stale-tag', 'stale'));
      const b = tr.insertCell(); b.className = 'n big'; b.textContent = pc(r.yld);
      for (const p of ['1w', '1m', '1y']) {
        const c = bpc(r.yld, r['base_' + p]); const td = tr.insertCell(); td.className = 'n ' + (c > 0 ? 'up' : c < 0 ? 'dn' : '');
        td.textContent = sbp(c); tip(td, 'vs ' + pc(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
      }
      const d = tr.insertCell(); d.className = 'n'; d.textContent = dShort(r.as_of);
    }
  })();
  (() => {
    const tb = $('spread-rows'); let grp = null;
    for (const r of rows('spreads').sort((a, b) => a.order - b.order)) {
      if (r.group !== grp) { grp = r.group; const g = tb.insertRow(); g.className = 'grp'; const gc = g.insertCell(); gc.colSpan = 6; gc.textContent = grp; }
      const tr = tb.insertRow();
      const a = tr.insertCell(); a.className = 'nm'; a.append(T(r.name)); if (r.stale) a.append(el('span', 'stale-tag', 'stale'));
      const sm = el('small'); sm.append(link(r.url, r.source), T(' · as of ' + dLong(r.as_of))); a.append(sm);
      const b = tr.insertCell(); b.className = 'n big'; b.textContent = pc(r.oas);
      for (const p of ['1m', '1y']) {
        const c = bpc(r.oas, r['base_' + p]); const td = tr.insertCell(); td.className = 'n ' + (c > 0 ? 'up' : c < 0 ? 'dn' : '');
        td.textContent = sbp(c); tip(td, 'vs ' + pc(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
      }
      const rg = tr.insertCell(); const lo = +r.win_min, hi = +r.win_max, f = (x) => ((x - lo) / (hi - lo) * 100).toFixed(1) + '%';
      const bx = el('div', 'rb-range'); bx.append(el('div', 'bar')); const md = el('div', 'md'); md.style.left = f(+r.win_median); bx.append(md);
      const dot = el('div', 'dot'); dot.style.left = f(+r.oas); bx.append(dot); rg.append(bx);
      rg.append(el('small', null, pc(lo) + ' – ' + pc(hi) + ' · median ' + pc(r.win_median) + ' · since ' + fmt(r.window_start, { month: 'short', year: 'numeric' })));
      tip(rg, 'Low ' + pc(lo) + ' on ' + dLong(r.win_min_date) + '; high ' + pc(hi) + ' on ' + dLong(r.win_max_date));
      const p = tr.insertCell(); p.className = 'n'; p.textContent = ord(+r.win_pctile);
    }
  })();

  // context numbers + lede
  (() => {
    const y = Object.fromEntries(rows('yields').map((r) => [r.key, +r.yld]));
    const s = Object.fromEntries(rows('spreads').map((r) => [r.key, r]));
    const t10 = rows('ust_hist').map((r) => r.y10).filter(isnum);
    const cx = {
      ust10: pc(y.ust10), tips10: pc(y.tips10), ust10_pct: t10.length ? Math.round(t10.filter((x) => x < y.ust10).length / t10.length * 100) + '%' : '—',
      curve_bp: sbp(bpc(y.ust10, y.ust2)), hy: s.hy && pc(s.hy.oas), hy_pct: s.hy && s.hy.win_pctile + '%', ccc: s.ccc && pc(s.ccc.oas), ccc_pct: s.ccc && s.ccc.win_pctile + '%',
      bb: s.bb && pc(s.bb.oas), baa: s.baa && pc(s.baa.oas), baa_tighter: s.baa && (100 - s.baa.win_pctile) + '%',
    };
    document.querySelectorAll('[data-ctx]').forEach((e) => { e.textContent = cx[e.dataset.ctx] || '—'; });
    const fed = rows('policy').find((r) => r.key === 'fed');
    const today = new Date().toISOString().slice(0, 10);
    const next = rows('outlook').filter((r) => r.date && r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    const L = $('rb-lede');
    if (fed) L.append(T('The Fed funds target is '), el('b', null, fed.rate), T(' (as of ' + dLong(fed.last_decision_date) + '). '));
    if (next) L.append(T('Next up is the ' + next.bank + ' on ' + dDay(next.date) + ', where the expectation was '), el('b', null, next.expects.toLowerCase()), T(' (' + next.basis.toLowerCase() + (next.exp_asof ? ', ' + dShort(next.exp_asof) : '') + '). '));
    L.append(T('The 10-year Treasury yields '), el('b', null, cx.ust10), T(' and the high-yield spread is '), el('b', null, cx.hy || '—'), T('.'));
  })();

  // ---------- line charts (plain SVG) ----------
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const COL = ['var(--c0)', 'var(--c1)', 'var(--c2)'];
  function niceTicks(lo, hi, n) {
    const span = hi - lo || 1; const raw = span / n; const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
    const out = []; for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(+t.toFixed(10)); return { ticks: out, lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step };
  }
  function lineChart(box, { data, x, series, yfmt, med }) {
    box.replaceChildren();
    if (!data.length) { box.textContent = 'No data.'; return; }
    const W = Math.max(260, box.clientWidth || 600), H = box.classList.contains('sm') ? 170 : 220, m = { t: 10, r: 12, b: 24, l: 42 };
    const xs0 = x(data[0]), xs1 = x(data[data.length - 1]);
    const X = (d) => m.l + (d - xs0) / (xs1 - xs0 || 1) * (W - m.l - m.r);
    const vals = data.flatMap((r) => series.map((s) => r[s.k])).filter(isnum).map(Number); if (isnum(med)) vals.push(med);
    const nt = niceTicks(Math.min(...vals), Math.max(...vals), 4);
    const Y = (val) => H - m.b - (val - nt.lo) / (nt.hi - nt.lo || 1) * (H - m.t - m.b);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': series.map((s) => s.label).join(', ') + ' over time' });
    for (const t of nt.ticks) { svg.append(sv('line', { class: 'gl', x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) })); const tx = sv('text', { x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end' }); tx.textContent = yfmt(t); svg.append(tx); }
    svg.append(sv('line', { class: 'ax', x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    const y0 = new Date(xs0).getUTCFullYear(), y1 = new Date(xs1).getUTCFullYear(); const yStep = Math.max(1, Math.ceil((y1 - y0 + 1) / Math.max(2, Math.floor(W / 90))));
    for (let yr = y0 + 1; yr <= y1; yr += yStep) { const d = Date.UTC(yr, 0, 1); const tx = sv('text', { x: X(d), y: H - 6, 'text-anchor': 'middle' }); tx.textContent = yr; svg.append(tx); svg.append(sv('line', { class: 'ax', x1: X(d), x2: X(d), y1: H - m.b, y2: H - m.b + 4 })); }
    if (isnum(med)) { svg.append(sv('line', { class: 'med', x1: m.l, x2: W - m.r, y1: Y(med), y2: Y(med) })); const tx = sv('text', { x: W - m.r - 4, y: Y(med) + 14, 'text-anchor': 'end' }); tx.textContent = 'median ' + yfmt(med); svg.append(tx); }
    series.forEach((s, i) => {
      const pts = data.filter((r) => isnum(r[s.k])); if (!pts.length) return;
      svg.append(sv('path', { fill: 'none', 'stroke-width': 1.75, style: 'stroke:' + COL[s.c ?? i], d: pts.map((r, j) => (j ? 'L' : 'M') + X(x(r)).toFixed(1) + ',' + Y(+r[s.k]).toFixed(1)).join('') }));
      const l = pts[pts.length - 1]; svg.append(sv('circle', { r: 3, cx: X(x(l)), cy: Y(+l[s.k]), style: 'fill:' + COL[s.c ?? i] }));
    });
    const guide = sv('line', { y1: m.t, y2: H - m.b, style: 'stroke:var(--ref);display:none' }); svg.append(guide);
    const tp = el('div', 'rb-tip'); tp.style.display = 'none';
    const hit = sv('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
    const move = (ev) => {
      const rc = svg.getBoundingClientRect(); const px = (ev.clientX - rc.left) / rc.width * W;
      const target = xs0 + (px - m.l) / (W - m.l - m.r) * (xs1 - xs0);
      let r = data[0]; for (const d of data) { if (Math.abs(x(d) - target) < Math.abs(x(r) - target)) r = d; }
      const gx = X(x(r)); guide.setAttribute('x1', gx); guide.setAttribute('x2', gx); guide.style.display = '';
      tp.replaceChildren(el('div', 'd', r.date ? dLong(r.date) : fmt(r.month + '-01', { month: 'short', year: 'numeric' })));
      series.forEach((s) => tp.append(el('div', null, s.label + ': ' + (isnum(r[s.k]) ? yfmt(+r[s.k]) : '—'))));
      tp.style.display = ''; const bw = box.clientWidth, tw = tp.offsetWidth; tp.style.left = Math.min(Math.max(0, gx / W * bw + 10), bw - tw) + 'px'; tp.style.top = '4px';
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { tp.style.display = 'none'; guide.style.display = 'none'; });
    svg.append(hit); box.append(svg, tp);
  }
  const ms = (s) => pd(s).getTime();
  const draw = () => {
    const U = rows('ust_hist'), SH = rows('spread_hist'), B = rows('baa_hist');
    const onRates = !$('rates').hidden;
    if (onRates) lineChart($('ust-chart'), { data: U, x: (r) => ms(r.date), yfmt: (v) => v.toFixed(1) + '%', series: [{ k: 'y3m', label: '3-month' }, { k: 'y2', label: '2-year' }, { k: 'y10', label: '10-year' }] });
    for (const [hy, ig] of [['hy-chart', 'ig-chart'], ['ov-hy-chart', 'ov-ig-chart']]) {
      const box = $(hy); if (box.closest('.mt-panel').hidden) continue;
      lineChart(box, { data: SH, x: (r) => ms(r.date), yfmt: (v) => v.toFixed(1) + '%', med: median(SH.map((r) => r.hy)), series: [{ k: 'hy', label: 'High yield OAS', c: 0 }] });
      lineChart($(ig), { data: SH, x: (r) => ms(r.date), yfmt: (v) => v.toFixed(2) + '%', med: median(SH.map((r) => r.ig)), series: [{ k: 'ig', label: 'Investment grade OAS', c: 1 }] });
    }
    if (onRates) lineChart($('baa-chart'), { data: B, x: (r) => ms(r.month + '-01'), yfmt: (v) => v.toFixed(1) + '%', med: median(B.map((r) => r.spread)), series: [{ k: 'spread', label: 'Baa − 10Y', c: 2 }] });
  };
  charts.push(draw);
  draw();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 200); });

  // ---------- footer ----------
  const f = $('foot');
  f.append(el('p', null, 'Data refreshes automatically every Tuesday–Saturday at about 6:47 AM Singapore time, after the US close. Sources: Yahoo Finance, Eastmoney, FRED (St. Louis Fed; ICE BofA and Moody\'s series), ECB Data Portal, Bank of England, Japan Ministry of Finance, Google News; policy rates and calendar from central bank websites.'));
  f.append(el('p', null, 'For information only, not investment advice. Figures may be delayed or revised by their sources.'));
})();
