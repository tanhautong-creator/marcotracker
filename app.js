'use strict';
(async function () {
  // ================= helpers =================
  const $ = (id) => document.getElementById(id);
  const el = (tag, c, txt) => { const e = document.createElement(tag); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const T = (s) => document.createTextNode(s);
  const link = (u, txt) => { if (/^https?:\/\//.test(u || '')) { const a = el('a', null, txt); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; } return T(txt); };
  const isnum = (v) => v != null && v !== '' && !isNaN(v);
  const pct = (v) => !isnum(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
  const pc = (v, d = 2) => !isnum(v) ? '—' : (+v).toFixed(d) + '%';
  const sbn = (v) => !isnum(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v);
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
  const bpc = (a, b) => isnum(a) && isnum(b) ? Math.round((a - b) * 100) : null;
  const median = (a) => { const s = a.filter(isnum).map(Number).sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  // positive = green, negative = red, everywhere
  const shade = (td, v, cap) => {
    if (!isnum(v) || v === 0) return;
    td.classList.add(v > 0 ? 'good' : 'bad');
    td.style.setProperty('--a', Math.min(22, Math.abs(v) / cap * 22).toFixed(1) + '%');
  };
  const pill = (label, v, f = pct) => { const p = el('span', 'pill'); p.append(el('small', null, label), el('span', v > 0 ? 'pos' : v < 0 ? 'neg' : '', f(v))); return p; };

  // tap-or-hover tooltip
  const pop = $('tip');
  const showTip = (t, x, y) => { pop.textContent = t; pop.hidden = false; const w = pop.offsetWidth; pop.style.left = Math.min(Math.max(6, x - w / 2), innerWidth - w - 6) + 'px'; pop.style.top = Math.max(6, y - pop.offsetHeight - 10) + 'px'; };
  document.addEventListener('pointerover', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t && e.pointerType === 'mouse') { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.top); } });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('[data-tip]')) pop.hidden = true; });
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.top); } else pop.hidden = true; });
  addEventListener('scroll', () => { pop.hidden = true; }, { passive: true });
  const tip = (e, t) => { if (t) e.dataset.tip = t; return e; };

  // ================= navigation =================
  const SUBS = { equities: ['global', 'themes'], income: ['credit', 'rates', 'calendar', 'policy', 'news'] };
  const RESEARCH = ['outlooks', 'banks', 'dataroom'];
  const cur = { tab: 'overview', equities: 'global', income: 'credit', last: { markets: 'overview', research: 'outlooks' } };
  const redraws = [];
  const redrawVisible = () => redraws.forEach(([box, fn]) => { if (box.offsetParent !== null) fn(); });
  function nav(path, opts = {}) {
    const [tab, sub] = (path || '').split('/');
    cur.tab = ['overview', 'equities', 'income', ...RESEARCH].includes(tab) ? tab : 'overview';
    const mode = RESEARCH.includes(cur.tab) ? 'research' : 'markets'; cur.last[mode] = cur.tab;
    document.body.dataset.mode = mode;
    document.querySelectorAll('.mode button').forEach((b) => { const on = b.dataset.mode === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    document.querySelectorAll('.tab').forEach((b) => { b.hidden = b.dataset.mode !== mode; });
    if (sub && SUBS[cur.tab] && SUBS[cur.tab].includes(sub)) cur[cur.tab] = sub;
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== cur.tab; });
    document.querySelectorAll('.tab').forEach((b) => { const on = b.dataset.tab === cur.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    for (const t of Object.keys(SUBS)) {
      document.querySelectorAll('#' + t + ' .subpanel').forEach((p) => { p.hidden = p.id !== t + '-' + cur[t]; });
      document.querySelectorAll('#' + t + ' .sub').forEach((b) => b.classList.toggle('on', b.dataset.sub === cur[t]));
    }
    const h = cur.tab + (SUBS[cur.tab] ? '/' + cur[cur.tab] : '');
    history.replaceState(null, '', '#' + h);
    if (!opts.keepScroll) scrollTo(0, 0);
    redrawVisible();
  }
  window.mtNav = nav;
  document.querySelectorAll('.mode button').forEach((b) => b.addEventListener('click', () => nav(cur.last[b.dataset.mode])));
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => nav(b.dataset.tab)));
  document.querySelectorAll('.sub').forEach((b) => b.addEventListener('click', () => nav(b.closest('.panel').id + '/' + b.dataset.sub)));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => nav(b.dataset.go)));
  $('refresh').addEventListener('click', () => { $('refresh').disabled = true; $('refresh').textContent = 'Refreshing…'; location.reload(); });
  // keep the page current while it is open: reload data every 5 minutes when visible and not mid-interaction
  let lastTouch = Date.now();
  ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach((e) => addEventListener(e, () => { lastTouch = Date.now(); }, { passive: true }));
  const y0 = +sessionStorage.getItem('mt-scroll'); if (y0) { sessionStorage.removeItem('mt-scroll'); setTimeout(() => scrollTo(0, y0), 600); }
  setInterval(() => {
    if (document.hidden || Date.now() - lastTouch < 60e3 || document.querySelector('tr.det')) return;
    sessionStorage.setItem('mt-scroll', String(scrollY)); location.reload();
  }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastTouch > 5 * 60e3) { lastTouch = Date.now(); sessionStorage.setItem('mt-scroll', String(scrollY)); location.reload(); } });

  // ================= load =================
  const v = Date.now();
  const files = ['indexes', 'index_hist', 'themes', 'theme_hist', 'drivers', 'headlines', 'policy', 'outlook', 'yields', 'spreads', 'spread_hist', 'ust_hist', 'baa_hist', 'status', 'fed_odds', 'macro'];
  const D = {};
  await Promise.all(files.map(async (f) => {
    try { const r = await fetch('data/' + f + '.json?v=' + v, { cache: 'no-store' }); D[f] = r.ok ? await r.json() : null; } catch (e) { D[f] = null; }
  }));
  const rows = (f) => (D[f] && (Array.isArray(D[f]) ? D[f] : D[f].rows)) || [];
  const NEWS = (D.headlines && D.headlines.items) || {};
  const DRV = new Map(rows('drivers').map((r) => [r.key, r]));
  const DRV_ASOF = D.drivers && D.drivers.asof;
  const P = ['1d', '1w', '1m', '3m', '6m', 'ytd', '1y'];

  // ================= live quotes =================
  // Eastmoney's public quote feed (delayed up to ~15 min; it allows this site via CORS). A quote is only used when the
  // feed's previous close matches our saved close, so a wrong or mismatched quote can never replace the saved figures.
  const IDX_LIVE = { spx: '100.SPX', csi: '1.000300', hsi: '100.HSI', kospi: '100.KS11', sxxp: '100.SXXP', sx5e: '100.SX5E', dax: '100.GDAXI', ftse: '100.FTSE', cac: '100.FCHI', eem: '107.EEM' };
  const TZ_OF = { SPX: 'America/New_York', '000300': 'Asia/Shanghai', HSI: 'Asia/Hong_Kong', KS11: 'Asia/Seoul', SXXP: 'Europe/Berlin', SX5E: 'Europe/Berlin', GDAXI: 'Europe/Berlin', FTSE: 'Europe/London', FCHI: 'Europe/Paris', SOX: 'America/New_York', NDX100: 'America/New_York' };
  const MKT_TZ = { 105: 'America/New_York', 107: 'America/New_York', 116: 'Asia/Hong_Kong', 176: 'Asia/Tokyo', 177: 'Asia/Seoul', 178: 'Asia/Taipei' };
  const secids = (sym) => { // Yahoo symbol -> Eastmoney secids to ask for
    if (sym === '^SOX') return ['251.SOX']; if (sym === '^NDX') return ['100.NDX100'];
    let m;
    if ((m = sym.match(/^(\d+)\.HK$/))) return ['116.' + m[1].padStart(5, '0')];
    if ((m = sym.match(/^(\w+)\.T$/))) return ['176.' + m[1]];
    if ((m = sym.match(/^(\w+)\.KS$/))) return ['177.' + m[1]];
    if ((m = sym.match(/^(\w+)\.TW$/))) return ['178.' + m[1]];
    if (/^[A-Z]{2,5}$/.test(sym)) return ['105.' + sym, '107.' + sym]; // US-listed ETF: Nasdaq or NYSE/Arca
    return []; };
  const LIVE = { at: null, n: 0, err: null, src: '' };
  const isoIn = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const minusMonths = (iso, n) => { const [y0, m0, d0] = iso.split('-').map(Number); let y = y0, m = m0 - n; while (m <= 0) { m += 12; y -= 1; }
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); return y + '-' + String(m).padStart(2, '0') + '-' + String(Math.min(d0, dim)).padStart(2, '0'); };
  const minusDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
  const onOrBefore = (h, iso) => { let b = null; for (const x of h) { if (x[0] <= iso) b = x; else break; } return b; };
  const near = (a, b) => isnum(a) && isnum(b) && b !== 0 && Math.abs(a / b - 1) < 0.002;
  // one quote against one saved close: 'new' (newer session, prev close matches), 'same' (same session as saved), or null (unusable)
  const judge = (x, close, asof) => {
    if (!x || !isnum(x.f2) || !isnum(x.f18) || !x.f124 || x.f2 <= 0) return null;
    const qd = x.qd || isoIn(x.f124 * 1000, x.tz);
    if (qd > asof) return near(x.f18, close) ? { kind: 'new', qd, px: x.f2, t: x.f124 * 1000 } : null;
    if (qd === asof) return { kind: 'same', qd, px: close, t: x.f124 * 1000 };
    return null; };
  const roll = (r, h, qd, px) => { // move a saved row forward to a new session's price and recompute its bases from history
    h.push([qd, px]);
    r.base_1d = r.close; r.base_1d_date = r.as_of;
    for (const [p, tgt] of [['1w', minusDays(qd, 7)], ['1m', minusMonths(qd, 1)], ['3m', minusMonths(qd, 3)], ['6m', minusMonths(qd, 6)], ['1y', minusMonths(qd, 12)]]) {
      const b = onOrBefore(h, tgt); if (b) { r['base_' + p] = b[1]; r['base_' + p + '_date'] = b[0]; } }
    if (qd.slice(0, 4) > r.as_of.slice(0, 4)) { r.base_ytd = r.close; r.base_ytd_date = r.as_of; }
    r.as_of = qd; r.close = px; };
  try {
    const want = new Set(Object.values(IDX_LIVE));
    for (const r of rows('themes')) (r.members ? r.members.map((m) => m.sym) : r.symbols || []).forEach((sym) => secids(sym).forEach((x) => want.add(x)));
    const all = [...want], got = new Map();
    const addEm = (j) => { for (const x of (j.data && j.data.diff) || []) { x.tz = TZ_OF[x.f12] || MKT_TZ[x.f13] || 'America/New_York'; got.set(x.f13 + '.' + x.f12, x); } };
    const getJson = async (url) => { const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 6000);
      try { return await (await fetch(url, { signal: ctl.signal, cache: 'no-store' })).json(); } finally { clearTimeout(to); } };
    await Promise.all(Array.from({ length: Math.ceil(all.length / 40) }, (_, k) => all.slice(k * 40, k * 40 + 40)).map(async (chunk) => {
      const qs = '/api/qt/ulist.np/get?fltt=2&fields=f12,f13,f2,f18,f124&ut=bd1d9ddb04089700cf9c27f6f7426281&secids=' + chunk.join(',');
      for (const host of ['https://push2.eastmoney.com', 'https://push2delay.eastmoney.com']) {
        try { addEm(await getJson(host + qs)); LIVE.src = 'Eastmoney'; return; } catch (e) { LIVE.err = 'Eastmoney: ' + (e && e.name === 'AbortError' ? 'timed out' : e); }
      }
    }));
    // fallback: Tencent quotes (loaded as a script, so no CORS needed) for anything Eastmoney didn't return
    const TC = (id) => { const [mk, c] = id.split('.'); return { '1.000300': 'sh000300', '100.HSI': 'hkHSI', '100.SPX': 'usINX' }[id]
      || (mk === '105' || mk === '107' ? 'us' + c : mk === '116' ? 'hk' + c : mk === '176' ? 'jp' + c : mk === '177' ? 'kr' + c : null); };
    const miss = all.filter((id) => !got.has(id) && TC(id));
    if (miss.length) {
      const codes = [...new Set(miss.map(TC))];
      await new Promise((res) => { const sc = document.createElement('script'); sc.charset = 'gbk'; sc.src = 'https://qt.gtimg.cn/q=' + codes.join(',') + '&_=' + Date.now();
        sc.onload = sc.onerror = res; setTimeout(res, 6000); document.head.append(sc); });
      for (const id of miss) {
        const v = window['v_' + TC(id)]; if (!v) continue; const f = v.split('~'); const px = +f[3], prev = +f[4];
        const m = (f[30] || '').match(/(\d{4})\D?(\d{2})\D?(\d{2})/); if (!m || !(px > 0) || !(prev > 0)) continue;
        const [mk, c] = id.split('.'); got.set(id, { f2: px, f18: prev, f12: c, f13: +mk, f124: Math.floor(Date.now() / 1000), qd: m[1] + '-' + m[2] + '-' + m[3], tz: 'UTC' });
        if (!/Tencent/.test(LIVE.src)) LIVE.src = LIVE.src ? LIVE.src + ' + Tencent' : 'Tencent';
      }
    }
    const q = (ids) => { for (const id of ids) if (got.has(id)) return got.get(id); return null; };
    const mark = (r, t) => { r.live = t; LIVE.n++; LIVE.at = Math.max(LIVE.at || 0, t); };
    // indexes
    const ih = (D.index_hist && D.index_hist.series) || {};
    for (const r of rows('indexes')) {
      if (!IDX_LIVE[r.key]) continue;
      const v = judge(q([IDX_LIVE[r.key]]), r.close, r.as_of); if (!v) continue;
      if (v.kind === 'new') { const h = (ih[r.key] || []).slice(); roll(r, h, v.qd, v.px); ih[r.key] = h; }
      mark(r, v.t);
    }
    // themes: single index/ETF, or an equal-weight basket repriced stock by stock (same formula as the saved series)
    const th = (D.theme_hist && D.theme_hist.series) || {};
    for (const r of rows('themes')) {
      if (r.stale) continue;
      if (!r.members) {
        const v = judge(q(secids((r.symbols || [])[0] || '')), r.close, r.as_of); if (!v) continue;
        if (v.kind === 'new') { const h = (th[r.key] || []).slice(); roll(r, h, v.qd, v.px); th[r.key] = h; }
        mark(r, v.t); continue;
      }
      const vs = r.members.map((m) => judge(q(secids(m.sym)), m.close, m.date));
      if (vs.some((v) => !v)) continue; // every stock must have a usable quote
      const news = vs.filter((v) => v.kind === 'new'); const t = Math.max(...vs.map((v) => v.t));
      if (news.length) {
        const qd = news.map((v) => v.qd).sort().pop(); if (qd <= r.as_of) continue;
        const px = Math.round(r.members.reduce((a, m, i2) => a + vs[i2].px / m.base * 100, 0) / r.members.length * 100) / 100;
        const h = (th[r.key] || []).slice(); roll(r, h, qd, px); th[r.key] = h;
      }
      mark(r, t);
    }
  } catch (e) { LIVE.err = String(e && e.name === 'AbortError' ? 'timed out' : e); }
  // hand the (possibly live) S&P 500 to the Bank House Views dashboard
  { const r = rows('indexes').find((x) => x.key === 'spx'); if (r) { window.MT_SPX = { close: r.close, as_of: r.as_of, live: r.live || null, hist: ((D.index_hist && D.index_hist.series) || {}).spx || [] }; dispatchEvent(new Event('mt-spx')); } }
  const withRet = (r, hist) => {
    const ret = {};
    for (const p of P) { const b = +r['base_' + p]; ret[p] = b ? Math.round((r.close / b - 1) * 10000) / 100 : null; }
    if (!isnum(ret['1y']) && hist && hist.length > 200) { const b = hist[0][1]; ret['1y'] = Math.round((r.close / b - 1) * 10000) / 100; }
    return Object.assign({}, r, { ret, hist: hist || [] });
  };
  const IH = (D.index_hist && D.index_hist.series) || {};
  const TH = (D.theme_hist && D.theme_hist.series) || {};
  const IDX = rows('indexes').slice().sort((a, b) => a.order - b.order).map((r) => withRet(Object.assign({ name: r.index, sub: r.market + ' · ' + r.currency, src: r.feed }, r), IH[r.key]));
  const themeRef = (r) => { const w = r.what || ''; const m = r.is_basket && w.match(/.*(?:basket of |: )(.+?) \(/);
    return m ? 'Basket: ' + m[1].replace(/ and /g, ', ') : (w.split(' (')[0] || r.symbols.join(', ')); };
  const THM = rows('themes').slice().sort((a, b) => a.order - b.order).map((r) => withRet(Object.assign({ group: r.region, sub: themeRef(r), src: r.what }, r), TH[r.key]));
  const latestOf = (a) => a.reduce((m, r) => r.as_of > m ? r.as_of : m, '');
  const oldestOf = (a) => a.reduce((m, r) => !m || r.as_of < m ? r.as_of : m, '');
  const latest = latestOf(IDX);
  const GROUPS = ['Americas', 'Asia', 'Europe', 'Emerging markets'];
  const TGROUPS = ['United States', 'China', 'India', 'Japan', 'Korea & Taiwan', 'ASEAN', 'Europe', 'Global'];
  const FALLBACK = { cac: ['sxxp', 'Europe-wide'], dax: ['sxxp', 'Europe-wide'], sx5e: ['sxxp', 'Europe-wide'], ftse: ['sxxp', 'Europe-wide'], hsi: ['csi', 'China markets'], csi: ['hsi', 'Hong Kong'] };
  const newsFor = (key) => { const own = NEWS[key] || []; if (own.length || !FALLBACK[key]) return [own, null]; return [NEWS[FALLBACK[key][0]] || [], FALLBACK[key][1]]; };

  // ================= status =================
  (() => {
    const s = D.status, st = $('status'); st.replaceChildren();
    const when = (s && s.run_at) || (D.indexes && D.indexes.updated);
    st.append(T('Updated ' + (when ? sgt(when) + ' (' + ago(when) + ')' : '—') + ' · auto every 30 min · '));
    const a = link('https://github.com/tanhautong-creator/marcotracker/actions/workflows/update-data.yml', 'pull fresh data');
    a.title = 'Opens GitHub: sign in, press "Run workflow", wait about 3 minutes, then tap Refresh. Automatic updates run every 30 minutes on weekdays and hourly at weekends; the page itself reloads every 5 minutes while open.';
    st.append(a);
    if (LIVE.n) st.append(T(' · prices live as of ' + sgt(new Date(LIVE.at).toISOString()) + ' (' + (LIVE.src || 'Eastmoney') + ', up to 15 min delay)'));
    else { const w = el('span', 'warn-note', ' · live prices could not load on this network (quote feeds blocked or down), showing saved closes'); w.title = LIVE.err || ''; st.append(w); }
    const failed = s && s.failed && s.failed.length ? s.failed : [];
    const bad = failed.filter((k) => !k.startsWith('news:'));
    const newsBad = failed.filter((k) => k.startsWith('news:'));
    if (newsBad.length) {
      st.append(T(' · '));
      const n = el('span', 'muted', 'headlines for ' + newsBad.length + ' item' + (newsBad.length > 1 ? 's' : '') + ' kept from the previous update');
      n.title = 'Google News limited requests this run: ' + newsBad.map((k) => k.slice(5)).join(', ');
      st.append(n);
    }
    if (bad.length) {
      st.append(T(' · '));
      const det = el('details'); det.append(el('summary', null, bad.length + ' source' + (bad.length > 1 ? 's' : '') + ' failed, older figures kept'));
      const ul = el('ul'); bad.forEach((k) => ul.append(el('li', null, k + ': ' + s.sources[k].detail))); det.append(ul); st.append(det);
    }
  })();

  // ================= sparkline =================
  const spark = (pts, fmtv) => {
    const td = el('td', 'sp');
    pts = (pts || []).filter((p) => isnum(p[1]));
    if (pts.length < 2) { td.textContent = '—'; return td; }
    const W = innerWidth < 560 ? 46 : 64, H = 18, vs = pts.map((p) => +p[1]), lo = Math.min(...vs), hi = Math.max(...vs);
    const X = (i) => (i / (pts.length - 1) * (W - 3) + 1).toFixed(1), Y = (val) => (H - 2 - (val - lo) / (hi - lo || 1) * (H - 4)).toFixed(1);
    const first = vs[0], last = vs[vs.length - 1];
    const col = last >= first ? 'var(--ok)' : 'var(--bad)';
    td.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true"><path fill="none" stroke-width="1.4" stroke-linejoin="round" style="stroke:' + col + '" d="' +
      vs.map((val, i) => (i ? 'L' : 'M') + X(i) + ',' + Y(val)).join('') + '"/><circle r="1.8" cx="' + X(vs.length - 1) + '" cy="' + Y(last) + '" style="fill:' + col + '"/></svg>';
    tip(td, '1Y: ' + fmtv(first) + ' (' + dShort(pts[0][0]) + ') → ' + fmtv(last) + ' (' + dShort(pts[pts.length - 1][0]) + ') · low ' + fmtv(lo) + ', high ' + fmtv(hi));
    return td;
  };

  // ================= line chart =================
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const COL = ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function niceTicks(lo, hi, n) {
    const span = hi - lo || Math.abs(hi) || 1; const raw = span / n; const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
    const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
    const out = []; for (let t = a; t <= b + 1e-9; t += step) out.push(+t.toFixed(10)); return { ticks: out, lo: a, hi: b };
  }
  function lineChart(box, { data, x, series, yfmt, med, height }) {
    box.replaceChildren();
    const pts0 = data.filter((r) => series.some((s) => isnum(r[s.k])));
    if (pts0.length < 2) { box.textContent = 'No data.'; return; }
    data = pts0;
    const W = Math.max(260, box.clientWidth || 600), H = height || (W < 500 ? 190 : 230), m = { t: 10, r: 10, b: 22, l: 40 };
    const xs0 = x(data[0]), xs1 = x(data[data.length - 1]);
    const X = (d) => m.l + (d - xs0) / (xs1 - xs0 || 1) * (W - m.l - m.r);
    const vals = data.flatMap((r) => series.map((s) => r[s.k])).filter(isnum).map(Number); if (isnum(med)) vals.push(med);
    const nt = niceTicks(Math.min(...vals), Math.max(...vals), 4);
    const Y = (val) => H - m.b - (val - nt.lo) / (nt.hi - nt.lo || 1) * (H - m.t - m.b);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': series.map((s) => s.label).join(', ') + ' over time' });
    for (const t of nt.ticks) { svg.append(sv('line', { class: 'gl', x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) })); const tx = sv('text', { x: m.l - 6, y: Y(t) + 3.5, 'text-anchor': 'end' }); tx.textContent = yfmt(t); svg.append(tx); }
    svg.append(sv('line', { class: 'ax', x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    // x ticks: years for long spans, months otherwise
    const spanDays = (xs1 - xs0) / 864e5, maxTicks = Math.max(2, Math.floor((W - m.l - m.r) / 58));
    const d0 = new Date(xs0), d1 = new Date(xs1); const ticks = [];
    if (spanDays > 900) {
      const yStep = Math.max(1, Math.ceil((d1.getUTCFullYear() - d0.getUTCFullYear() + 1) / maxTicks));
      for (let y = d0.getUTCFullYear() + 1; y <= d1.getUTCFullYear(); y += yStep) ticks.push([Date.UTC(y, 0, 1), String(y)]);
    } else {
      const months = Math.round(spanDays / 30.4); const mStep = [1, 2, 3, 6, 12].find((s) => months / s <= maxTicks) || 12;
      let y = d0.getUTCFullYear(), mo = d0.getUTCMonth() + 1; if (mo > 11) { mo = 0; y++; }
      while (Date.UTC(y, mo, 1) <= xs1) { if (mo % mStep === 0) ticks.push([Date.UTC(y, mo, 1), mo === 0 ? String(y) : MON[mo]]); mo++; if (mo > 11) { mo = 0; y++; } }
    }
    for (const [t, lbl] of ticks) { const tx = sv('text', { x: X(t), y: H - 6, 'text-anchor': 'middle' }); tx.textContent = lbl; svg.append(tx); svg.append(sv('line', { class: 'ax', x1: X(t), x2: X(t), y1: H - m.b, y2: H - m.b + 4 })); }
    if (isnum(med)) { svg.append(sv('line', { class: 'med', x1: m.l, x2: W - m.r, y1: Y(med), y2: Y(med) })); const tx = sv('text', { x: m.l + 4, y: Y(med) - 4 }); tx.textContent = 'median ' + yfmt(med); svg.append(tx); }
    series.forEach((s, i) => {
      const pts = data.filter((r) => isnum(r[s.k])); if (!pts.length) return;
      const c = s.color || COL[i % COL.length];
      svg.append(sv('path', { fill: 'none', 'stroke-width': 1.8, 'stroke-linejoin': 'round', style: 'stroke:' + c, d: pts.map((r, j) => (j ? 'L' : 'M') + X(x(r)).toFixed(1) + ',' + Y(+r[s.k]).toFixed(1)).join('') }));
      const l = pts[pts.length - 1]; svg.append(sv('circle', { r: 3, cx: X(x(l)), cy: Y(+l[s.k]), style: 'fill:' + c }));
    });
    const guide = sv('line', { y1: m.t, y2: H - m.b, style: 'stroke:var(--ref);display:none' }); svg.append(guide);
    const tp = el('div', 'ctip'); tp.style.display = 'none';
    const hit = sv('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
    const move = (ev) => {
      const rc = svg.getBoundingClientRect(); const px = (ev.clientX - rc.left) / rc.width * W;
      const target = xs0 + (px - m.l) / (W - m.l - m.r) * (xs1 - xs0);
      let r = data[0]; for (const d of data) { if (Math.abs(x(d) - target) < Math.abs(x(r) - target)) r = d; }
      const gx = X(x(r)); guide.setAttribute('x1', gx); guide.setAttribute('x2', gx); guide.style.display = '';
      tp.replaceChildren(el('div', 'd', r.date ? dLong(r.date) : fmt(r.month + '-01', { month: 'short', year: 'numeric' })));
      series.forEach((s) => tp.append(el('div', null, s.label + ': ' + (isnum(r[s.k]) ? yfmt(+r[s.k]) : '—'))));
      tp.style.display = ''; const bw = box.clientWidth, tw = tp.offsetWidth; tp.style.left = Math.min(Math.max(0, gx / W * bw + 10), bw - tw) + 'px'; tp.style.top = '2px';
    };
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { tp.style.display = 'none'; guide.style.display = 'none'; });
    svg.append(hit); box.append(svg, tp);
  }
  const ms = (s) => pd(s).getTime();
  const sinceDays = (data, xf, days) => { if (!days || !data.length) return data; const end = xf(data[data.length - 1]); return data.filter((r) => xf(r) >= end - days * 864e5); };
  // chip control: [{id,label,color?}], single or multi select
  function chips(ctl, label, items, sel, multi, onChange) {
    const wrap = el('span'); wrap.style.display = 'contents';
    if (label) ctl.append(el('span', null, label));
    const btns = items.map((it) => {
      const b = el('button', 'chip'); b.type = 'button';
      if (it.color) { const i = el('i'); i.style.background = it.color; b.append(i); }
      b.append(T(it.label));
      b.addEventListener('click', () => {
        if (multi) { if (sel.has(it.id)) { if (sel.size > 1) sel.delete(it.id); } else sel.add(it.id); } else { sel.clear(); sel.add(it.id); }
        btns.forEach((x, j) => x.classList.toggle('on', sel.has(items[j].id))); onChange();
      });
      b.classList.toggle('on', sel.has(it.id)); ctl.append(b); return b;
    });
  }

  // ================= returns table (global + themes) =================
  const SORTS = [['default', 'Default'], ['1d', '1D'], ['1w', '1W'], ['1m', '1M'], ['3m', '3M'], ['6m', '6M'], ['ytd', 'YTD'], ['1y', '1Y']];
  function returnTable(tbl, items, o) {
    let sortBy = 'default';
    const seg = o.seg;
    if (seg) {
      seg.replaceChildren(el('span', null, 'Sort'));
      SORTS.forEach(([k, l]) => { const b = el('button', 'chip' + (k === sortBy ? ' on' : ''), l); b.type = 'button'; b.dataset.k = k; b.addEventListener('click', () => { sortBy = k; draw(); }); seg.append(b); });
    }
    const cols = [['1d', '1D', 3], ['1w', '1W', 3], ['1m', '1M', 10], ['3m', '3M', 15], ['6m', '6M', 20], ['ytd', 'YTD', 25]];
    function draw(openKey) {
      if (seg) seg.querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', b.dataset.k === sortBy));
      tbl.replaceChildren();
      const cap = tbl.createCaption(); cap.textContent = 'Price change, %';
      const th = tbl.createTHead().insertRow();
      th.append(el('th', null, o.nameHead || 'Index'));
      cols.forEach(([k, l]) => { const h = el('th', 'srt' + (sortBy === k ? ' on' : ''), l + (sortBy === k ? ' ↓' : '')); h.addEventListener('click', () => { sortBy = sortBy === k ? 'default' : k; draw(); }); th.append(h); });
      const h1 = el('th', 'srt' + (sortBy === '1y' ? ' on' : ''), '1Y' + (sortBy === '1y' ? ' ↓' : '')); h1.style.textAlign = 'right'; h1.addEventListener('click', () => { sortBy = sortBy === '1y' ? 'default' : '1y'; draw(); }); th.append(h1);
      const tb = tbl.createTBody();
      const addRow = (r) => {
        const tr = tb.insertRow(); tr.className = 'row'; tr.dataset.key = r.key;
        const n = tr.insertCell(); n.className = 'nm'; n.append(T(r.name)); if (r.stale && !r.live) n.append(el('span', 'stale-tag', 'stale')); if (r.live && Date.now() - r.live < 40 * 60e3) { const lt = el('span', 'live-tag', 'LIVE'); lt.title = 'Eastmoney quote at ' + sgt(new Date(r.live).toISOString()) + ' (delayed up to 15 min)'; n.append(lt); }
        n.append(el('small', null, (o.compact ? '' : r.sub + ' · ') + num(r.close) + ' · ' + dShort(r.as_of)));
        cols.forEach(([p, , cap]) => { const val = r.ret[p]; const td = tr.insertCell(); td.textContent = isnum(val) ? (Math.abs(val) < 0.05 ? '0.0' : (val > 0 ? '+' : '') + val.toFixed(1)) : '—'; td.title = pct(val); shade(td, val, cap); });
        tr.append(spark(r.hist, num));
        tr.addEventListener('click', (e) => { if (e.target.closest('td.sp')) return; o.onRow ? o.onRow(r) : toggle(tr, r); });
        return tr;
      };
      if (sortBy === 'default') {
        for (const g of o.groups) {
          const gr = items.filter((r) => r.group === g); if (!gr.length) continue;
          const h = tb.insertRow(); h.className = 'grp'; const hc = h.insertCell(); hc.colSpan = 8; hc.textContent = g;
          gr.forEach(addRow);
        }
      } else {
        items.slice().sort((a, b) => (isnum(b.ret[sortBy]) ? b.ret[sortBy] : -1e9) - (isnum(a.ret[sortBy]) ? a.ret[sortBy] : -1e9)).forEach(addRow);
      }
      if (openKey) { const tr = tb.querySelector('tr.row[data-key="' + openKey + '"]'); if (tr) { toggle(tr, items.find((x) => x.key === openKey)); setTimeout(() => tr.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); } }
    }
    function toggle(tr, r) {
      const was = tr.classList.contains('open');
      tbl.querySelectorAll('tr.det').forEach((x) => x.remove()); tbl.querySelectorAll('tr.row.open').forEach((x) => x.classList.remove('open'));
      if (was) return;
      tr.classList.add('open');
      const dr = el('tr', 'det'); const td = el('td'); td.colSpan = 8; dr.append(td); tr.after(dr);
      const box = el('div', 'det-box'); td.append(box);
      const stats = el('div', 'stats');
      const st = (l, val, cls, t) => { const s = el('div', 'stat'); s.append(el('small', null, l), el('b', cls || '', val)); tip(s, t); stats.append(s); };
      st('Close · ' + dShort(r.as_of), num(r.close));
      for (const [p, l] of [['1y', '1Y']]) st(l, pct(r.ret[p]), r.ret[p] > 0 ? 'pos' : r.ret[p] < 0 ? 'neg' : '', r['base_' + p + '_date'] && 'vs ' + num(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date']));
      const hv = r.hist.map((x) => x[1]);
      if (hv.length) { const hiI = hv.indexOf(Math.max(...hv)), loI = hv.indexOf(Math.min(...hv)); st('1Y High', num(hv[hiI]), '', 'on ' + dLong(r.hist[hiI][0])); st('1Y Low', num(hv[loI]), '', 'on ' + dLong(r.hist[loI][0])); }
      box.append(stats);
      const ctl = el('div', 'chart-ctl'); const ch = el('div', 'chart'); box.append(ctl, ch);
      const data = r.hist.map(([d, c]) => ({ date: d, c }));
      const rng = new Set(['365']);
      const drawC = () => lineChart(ch, { data: sinceDays(data, (q) => ms(q.date), +[...rng][0]), x: (q) => ms(q.date), yfmt: (val) => val >= 1000 ? Math.round(val).toLocaleString('en-US') : val.toFixed(val < 10 ? 2 : 1), series: [{ k: 'c', label: r.name, color: r.ret['1y'] >= 0 ? 'var(--ok)' : 'var(--bad)' }], height: 170 });
      chips(ctl, 'Range', [{ id: '30', label: '1M' }, { id: '91', label: '3M' }, { id: '182', label: '6M' }, { id: '365', label: '1Y' }], rng, false, drawC);
      drawC();
      const src = el('div', 'det-src'); src.append(T('Tracks: ' + r.src + (r.feed && r.src !== r.feed ? ' · data: ' + r.feed : '') + '. Tap the chart for values.')); box.append(src);
      const lk = el('div', 'det-links'); const b = el('button', 'link-btn', 'Headlines & drivers ↓'); b.type = 'button';
      b.addEventListener('click', () => { const c = $(o.cardPrefix + r.key); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } });
      lk.append(b); box.append(lk);
    }
    draw();
    return { draw, open: (k) => draw(k) };
  }

  // ================= news cards =================
  function headlineList(items, n) {
    const ul = el('ul', 'hl');
    if (!items || !items.length) { ul.append(el('li', 'src', 'No headlines from established outlets in the last 7 days.')); return ul; }
    for (const h of items.slice(0, n)) { const li = el('li'); li.append(link(h.url, h.title), T(' '), el('span', 'src', '· ' + (h.source || '?') + ', ' + ago(h.published))); ul.append(li); }
    return ul;
  }
  function driverCards(box, items, groups, newsKey, prefix) {
    for (const g of groups) {
      const gr = items.filter((r) => r.group === g); if (!gr.length) continue;
      box.append(el('h3', 'reg-h', g));
      const grid = el('div', 'cards');
      for (const r of gr) {
        const c = el('article', 'card ncard'); c.id = prefix + r.key;
        const top = el('div', 'top2'); top.append(el('h3', null, r.name), el('span', 'src', num(r.close) + ' · ' + dShort(r.as_of))); c.append(top);
        const cp = el('div', 'chips'); [['1D', '1d'], ['1W', '1w'], ['1M', '1m'], ['YTD', 'ytd']].forEach(([l, p]) => cp.append(pill(l, r.ret[p]))); c.append(cp);
        const [items2, fb] = newsFor(newsKey(r));
        if (fb) c.append(el('div', 'k', 'No headlines specific to this index; showing ' + fb + ' news.'));
        c.append(headlineList(items2, 4));
        const d = DRV.get(r.key);
        if (d && prefix === 'gl-card-') {
          const det = el('details', 'old'); det.append(el('summary', null, 'Earlier analysis, as of ' + dShort(DRV_ASOF) + ' (sourced)'));
          det.append(el('p', null, d.what)); const ul = el('ul');
          for (const w of d.why || []) { const li = el('li'); li.append(T(w.text + ' ')); if (w.unverified) li.append(el('span', 'flag', 'unverified'), T(' ')); const s = el('span', 'src'); s.append(T('('), link(w.url, w.source), T(')')); li.append(s); ul.append(li); }
          det.append(ul); c.append(det);
        }
        grid.append(c);
      }
      box.append(grid);
    }
  }

  // ================= EQUITIES =================
  const oldest = oldestOf(IDX);
  $('gl-dates').replaceChildren(T(LIVE.n ? 'Prices to ' : 'Closes to '), el('b', null, latest ? dDay(latest) : '—'), T(oldest && oldest !== latest ? ' · some markets last priced ' + dDay(oldest) : ''), T(LIVE.n ? ' · rows marked LIVE are intraday, delayed up to 15 min' : ''));
  const GL = returnTable($('gl-table'), IDX, { groups: GROUPS, seg: $('gl-sort'), cardPrefix: 'gl-card-' });
  driverCards($('gl-drivers'), IDX, GROUPS, (r) => r.key, 'gl-card-');

  const tl = latestOf(THM), to = oldestOf(THM);
  $('th-dates').replaceChildren(T(LIVE.n ? 'Prices to ' : 'Closes to '), el('b', null, tl ? dDay(tl) : '—'), T(to && to !== tl ? ' · some last priced ' + dDay(to) : ''), T(' · ' + THM.length + ' themes'));
  const CATS = ['AI & Tech', 'Banks', 'Consumer', 'Healthcare', 'Industrials', 'ESG & Clean Energy', 'Broad Market'].filter((c) => THM.some((r) => r.cat === c));
  const catSel = new Set(['all']);
  const catBox = el('div', 'seg'); $('th-sort').before(catBox);
  let TT;
  const drawThemes = (openKey) => {
    const list = THM.filter((r) => catSel.has('all') || catSel.has(r.cat));
    TT = returnTable($('th-table'), list, { groups: TGROUPS, seg: $('th-sort'), cardPrefix: 'th-card-', nameHead: 'Theme' });
    $('th-drivers').replaceChildren(); driverCards($('th-drivers'), list, TGROUPS, (r) => 'th_' + r.key, 'th-card-');
    if (openKey) TT.open(openKey);
  };
  chips(catBox, 'Show', [{ id: 'all', label: 'All' }].concat(CATS.map((c) => ({ id: c, label: c }))), catSel, false, () => drawThemes());
  drawThemes();
  const openTheme = (k) => { if (!catSel.has('all')) { catSel.clear(); catSel.add('all'); catBox.querySelectorAll('.chip').forEach((b, i) => b.classList.toggle('on', i === 0)); drawThemes(k); } else TT.open(k); };
  THM.forEach((r) => { const li = el('li'); li.append(el('b', null, r.name + ': '), T(r.src + '.')); $('th-notes').append(li); });
  $('th-notes').append(el('li', null, 'Returns are price returns in the currency shown; ETF prices exclude dividends and include a small fee drag. Theme news comes from a Google News search for the theme, kept only from established news organisations.'));

  // ================= INCOME: credit =================
  const SP = rows('spreads').slice().sort((a, b) => a.order - b.order);
  const SH = rows('spread_hist');
  const spAsof = SP.reduce((m, r) => r.as_of > m ? r.as_of : m, '');
  $('cr-dates').replaceChildren(T('As of '), el('b', null, spAsof ? dDay(spAsof) : '—'), T(' (FRED publishes ICE BofA data with a one-day lag)'));
  const OAS = { hy: 'High Yield', bb: 'BB', ccc: 'CCC & Lower', ig: 'Investment Grade', bbb: 'BBB' };
  const oasCol = { hy: 'var(--c0)', bb: 'var(--c2)', ccc: 'var(--c4)', ig: 'var(--c1)', bbb: 'var(--c3)' };
  const spSpark = (key) => spark(SH.slice(-53).map((w) => [w.date, w[key]]), (x) => pc(x));
  function creditTable(tbl, compact, onRow) {
    tbl.replaceChildren();
    const th = tbl.createTHead().insertRow();
    const hd = compact ? ['Index', 'Spread', '1W', '1M', 'Pctile', '1Y'] : ['Index', 'Spread', '1W', '1M', '3M', '6M', '1Y', 'Trend']; hd.forEach((h, i) => { const c = el('th', null, h); if (i === hd.length - 1) c.style.textAlign = 'right'; th.append(c); });
    if (!compact) { const cap = tbl.createCaption(); cap.textContent = 'Change, bp'; }
    const tb = tbl.createTBody(); let grp = null;
    for (const r of SP.filter((x) => !compact || OAS[x.key])) {
      if (r.group !== grp) { grp = r.group; const g = tb.insertRow(); g.className = 'grp'; const gc = g.insertCell(); gc.colSpan = compact ? 6 : 8; gc.textContent = grp; }
      const tr = tb.insertRow(); tr.className = 'row'; tr.dataset.key = r.key;
      const n = tr.insertCell(); n.className = 'nm'; n.append(T(OAS[r.key] || 'Baa − 10Y Treasury')); if (r.stale) n.append(el('span', 'stale-tag', 'stale'));
      if (!compact) n.append(el('small', null, r.source));
      const s = tr.insertCell(); s.className = 'big'; s.textContent = pc(r.oas);
      const chg = (p) => bpc(r.oas, r['base_' + p]);
      (compact ? [['1w', 30], ['1m', 60]] : [['1w', 30], ['1m', 60], ['3m', 90], ['6m', 120]]).forEach(([p, cap]) => { const td = tr.insertCell(); td.textContent = compact ? sbp(chg(p)) : sbn(chg(p)); shade(td, chg(p), cap); tip(td, 'vs ' + pc(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date'])); });
      if (compact) tr.insertCell().textContent = ord(+r.win_pctile);
      else { const td = tr.insertCell(); td.textContent = sbn(chg('1y')); shade(td, chg('1y'), 150); tip(td, 'vs ' + pc(r.base_1y) + ' on ' + dLong(r.base_1y_date)); }
      tr.append(OAS[r.key] ? spSpark(r.key) : (() => { const B = rows('baa_hist').slice(-13).map((x) => [x.month + '-01', x.spread]); return spark(B, (x) => pc(x)); })());
      tr.addEventListener('click', () => onRow(tr, r));
    }
  }
  function creditDetail(tbl, tr, r) {
    const was = tr.classList.contains('open');
    tbl.querySelectorAll('tr.det').forEach((x) => x.remove()); tbl.querySelectorAll('tr.row.open').forEach((x) => x.classList.remove('open'));
    if (was) return;
    tr.classList.add('open');
    const dr = el('tr', 'det'); const td = el('td'); td.colSpan = 8; dr.append(td); tr.after(dr);
    const box = el('div', 'det-box'); td.append(box);
    const stats = el('div', 'stats');
    const st = (l, val, t) => { const s = el('div', 'stat'); s.append(el('small', null, l), el('b', null, val)); tip(s, t); stats.append(s); };
    st('Percentile', ord(+r.win_pctile), 'Share of daily closes since ' + dLong(r.window_start) + ' below today');
    st('Median', pc(r.win_median), 'Since ' + dLong(r.window_start));
    st('Low', pc(r.win_min), 'on ' + dLong(r.win_min_date)); st('High', pc(r.win_max), 'on ' + dLong(r.win_max_date));
    st('1Y Ago', pc(r.base_1y), 'on ' + dLong(r.base_1y_date));
    box.append(stats);
    const src = el('div', 'det-src'); src.append(T('Window since ' + dLong(r.window_start) + '. Low on ' + dLong(r.win_min_date) + ', high on ' + dLong(r.win_max_date) + '. Source: '), link(r.url, r.source), T(r.note ? '. ' + r.note + '.' : '.')); box.append(src);
  }
  creditTable($('cr-table'), false, (tr, r) => creditDetail($('cr-table'), tr, r));
  creditTable($('ov-cr'), true, (tr, r) => { nav('income/credit'); const t2 = $('cr-table').querySelector('tr.row[data-key="' + r.key + '"]'); if (t2) { creditDetail($('cr-table'), t2, r); t2.scrollIntoView({ block: 'center' }); } });
  $('ov-cr-asof').textContent = spAsof ? 'As of ' + dDay(spAsof) + '. Pctile = where today sits among daily closes since ' + dLong((SP[0] || {}).window_start) + '. Positive changes in green.' : '';
  // credit charts
  const crSel = new Set(['hy', 'bb']), crRng = new Set(['365']);
  const drawCr = () => lineChart($('cr-chart'), { data: sinceDays(SH, (r) => ms(r.date), +[...crRng][0]), x: (r) => ms(r.date), yfmt: (v2) => v2.toFixed(v2 < 3 ? 2 : 1) + '%', series: [...crSel].map((k) => ({ k, label: OAS[k], color: oasCol[k] })), med: crSel.size === 1 ? median(sinceDays(SH, (r) => ms(r.date), +[...crRng][0]).map((r) => r[[...crSel][0]])) : null });
  chips($('cr-ctl'), 'Show', Object.keys(OAS).map((k) => ({ id: k, label: OAS[k], color: oasCol[k] })), crSel, true, drawCr);
  $('cr-ctl').append(el('span', 'gap'));
  chips($('cr-ctl'), 'Range', [{ id: '182', label: '6M' }, { id: '365', label: '1Y' }, { id: '0', label: 'Max' }], crRng, false, drawCr);
  redraws.push([$('cr-chart'), drawCr]);
  const B = rows('baa_hist');
  const drawBaa = () => lineChart($('baa-chart'), { data: B, x: (r) => ms(r.month + '-01'), yfmt: (v2) => v2.toFixed(1) + '%', med: median(B.map((r) => r.spread)), series: [{ k: 'spread', label: 'Baa − 10Y', color: 'var(--c2)' }] });
  redraws.push([$('baa-chart'), drawBaa]);
  // overview OAS chart
  const ovSel = new Set(['hy']), ovRng = new Set(['365']);
  const drawOv = () => { const k = [...ovSel][0]; const bx = $('ov-oas-chart'); bx.replaceChildren(); const fh = Math.max(170, Math.min(420, bx.clientHeight - 4)); const d = sinceDays(SH, (r) => ms(r.date), +[...ovRng][0]); lineChart($('ov-oas-chart'), { data: d, x: (r) => ms(r.date), yfmt: (v2) => v2.toFixed(v2 < 3 ? 2 : 1) + '%', med: median(d.map((r) => r[k])), series: [{ k, label: OAS[k] + ' OAS', color: oasCol[k] }], height: fh }); };
  chips($('ov-oas-ctl'), null, [{ id: 'hy', label: 'High Yield' }, { id: 'ig', label: 'Inv. Grade' }, { id: 'ccc', label: 'CCC' }], ovSel, false, drawOv);
  $('ov-oas-ctl').append(el('span', 'gap'));
  chips($('ov-oas-ctl'), null, [{ id: '365', label: '1Y' }, { id: '0', label: '3Y' }], ovRng, false, drawOv);
  redraws.push([$('ov-oas-chart'), drawOv]);

  // ================= INCOME: risk-free =================
  const Y = rows('yields').slice().sort((a, b) => a.order - b.order);
  const yAsof = Y.reduce((m, r) => r.as_of > m ? r.as_of : m, '');
  $('rf-dates').replaceChildren(T('Latest '), el('b', null, yAsof ? dDay(yAsof) : '—'), T(' · each row shows its own date'));
  (() => {
    const tbl = $('rf-table'); tbl.createCaption().textContent = 'Change, bp'; const th = tbl.createTHead().insertRow();
    ['Bond', 'Yield', '1W', '1M', '3M', '6M', '1Y'].forEach((h) => th.append(el('th', null, h)));
    const tb = tbl.createTBody(); let grp = null;
    for (const r of Y) {
      if (r.market !== grp) { grp = r.market; const g = tb.insertRow(); g.className = 'grp'; const gc = g.insertCell(); gc.colSpan = 7; gc.append(T(r.market + ' · ')); const a = link(r.url, 'source'); gc.append(a); tip(gc, r.source + (r.note ? ' · ' + r.note : '')); }
      const tr = tb.insertRow();
      const n = tr.insertCell(); n.className = 'nm'; n.append(T(r.tenor)); if (r.stale) n.append(el('span', 'stale-tag', 'stale')); n.append(el('small', null, 'as of ' + dShort(r.as_of)));
      const b = tr.insertCell(); b.className = 'big'; b.textContent = pc(r.yld);
      [['1w', 25], ['1m', 50], ['3m', 80], ['6m', 110], ['1y', 150]].forEach(([p, cap]) => { const c = bpc(r.yld, r['base_' + p]); const td = tr.insertCell(); td.textContent = sbn(c); shade(td, c, cap); tip(td, 'vs ' + pc(r['base_' + p]) + ' on ' + dLong(r['base_' + p + '_date'])); });
    }
  })();
  const U = rows('ust_hist');
  const ustSel = new Set(['y3m', 'y2', 'y10']), ustRng = new Set(['365']);
  const UL = { y3m: ['3-Month', 'var(--c0)'], y2: ['2-Year', 'var(--c1)'], y10: ['10-Year', 'var(--c2)'] };
  const drawUst = () => lineChart($('ust-chart'), { data: sinceDays(U, (r) => ms(r.date), +[...ustRng][0]), x: (r) => ms(r.date), yfmt: (v2) => v2.toFixed(1) + '%', series: [...ustSel].map((k) => ({ k, label: UL[k][0], color: UL[k][1] })) });
  chips($('ust-ctl'), 'Show', Object.keys(UL).map((k) => ({ id: k, label: UL[k][0], color: UL[k][1] })), ustSel, true, drawUst);
  $('ust-ctl').append(el('span', 'gap'));
  chips($('ust-ctl'), 'Range', [{ id: '182', label: '6M' }, { id: '365', label: '1Y' }, { id: '0', label: '3Y' }], ustRng, false, drawUst);
  redraws.push([$('ust-chart'), drawUst]);

  // ================= INCOME: calendar + policy =================
  const POL = rows('policy');
  const reviewed = (f) => { const m = (D[f] && D[f].meta) || []; const b = m.find((x) => x.label === 'Built' || x.label === 'Reviewed'); return b ? b.value.slice(0, 10) : ''; };
  const srcLine = (text, url, asof) => { const s = el('span', 'rsrc'); s.append(T('Source: '), link(url, text)); if (asof) s.append(T(' · as of ' + dLong(asof))); return s; };
  (() => {
    $('cal-dates').textContent = reviewed('outlook') ? 'Last reviewed ' + dLong(reviewed('outlook')) + '. Tap a bank to filter.' : '';
    const O = rows('outlook').slice().sort((a, b) => (a.date || a.key.slice(-7) + '-31').localeCompare(b.date || b.key.slice(-7) + '-31'));
    const banks = [...new Set(O.map((r) => r.bank))];
    const short = (b) => ({ 'Federal Reserve': 'Fed', 'European Central Bank': 'ECB', 'Bank of England': 'BoE', 'Bank of Japan': 'BoJ', "People's Bank of China": 'PBoC', 'Reserve Bank of India': 'RBI', 'Bank of Korea': 'BoK', 'Monetary Authority of Singapore': 'MAS' }[b] || b);
    const sel = new Set(['all']);
    const box = $('cal-list');
    const f = el('div', 'filter'); box.before(f);
    const draw = () => {
      box.replaceChildren(); const today = new Date(); today.setUTCHours(0, 0, 0, 0);
      for (const r of O.filter((x) => sel.has('all') || sel.has(x.bank))) {
        const it = el('div', 'item'); const top = el('div', 'item-top');
        const a = el('div'); a.append(el('h3', null, r.bank), el('small', null, r.event));
        const dt = el('div', 'val');
        if (r.date) {
          const days = Math.round((pd(r.date) - today) / 864e5); if (days < 0) it.classList.add('past');
          dt.append(el('b', null, (r.start && r.start !== r.date ? fmt(r.start, { day: 'numeric' }) + '–' : '') + dShort(r.date) + ' ' + r.date.slice(0, 4)));
          const pr = POL.find((x) => x.bank === r.bank); const done = pr && pr.last_decision_date && pr.last_decision_date >= (r.start || r.date) && days <= 0;
          if (done) it.classList.add('past');
          dt.append(el('small', null, done ? 'decided: ' + pr.last_decision + ' · now ' + pr.rate : days > 0 ? 'in ' + days + (days === 1 ? ' day' : ' days') : days === 0 ? 'today' : 'past · see Policy Rates'));
        } else dt.append(el('b', null, 'TBC'), el('small', null, 'date not confirmed'));
        top.append(a, dt); it.append(top);
        const c = el('div', 'body');
        const ex = el('div'); ex.append(el('span', 'badge' + (r.basis === 'Market pricing' ? ' mkt' : r.basis === 'Press report' ? ' press' : ''), r.basis), el('b', null, r.expects)); c.append(ex);
        if (r.detail) c.append(el('div', null, r.detail));
        if (r.why && r.why !== '—') { const w = el('div'); w.append(el('b', null, 'Why: '), T(r.why)); c.append(w); }
        if (r.exp_source) c.append(srcLine(r.exp_source, r.exp_url, r.exp_asof));
        c.append(el('span', 'rsrc', 'Date: ' + r.date_source));
        it.append(c); box.append(it);
      }
    };
    chips(f, null, [{ id: 'all', label: 'All' }].concat(banks.map((b) => ({ id: b, label: short(b) }))), sel, false, draw);
    draw();
  })();
  (() => {
    const autoBanks = POL.filter((r) => r.auto).map((r) => ({ fed: 'Fed', ecb: 'ECB', boe: 'BoE', boj: 'BoJ', pboc: 'PBoC', rbi: 'RBI', bok: 'BoK', mas: 'MAS' }[r.key] || r.key.toUpperCase()));
    $('pol-dates').textContent = (autoBanks.length ? autoBanks.join(', ') + ' are checked against official sources about every 30 minutes; the others are entered by hand from their releases.' : '') + (reviewed('policy') ? ' Hand entries last reviewed ' + dLong(reviewed('policy')) + '.' : '');
    const box = $('pol-list');
    for (const r of rows('policy').sort((a, b) => a.order - b.order)) {
      const it = el('div', 'item'); const top = el('div', 'item-top');
      const a = el('div'); a.append(el('h3', null, r.bank), el('small', null, r.econ + ' · ' + r.instrument));
      const b = el('div', 'val'); b.append(el('b', null, r.rate), el('small', null, r.last_move + (r.last_move_date ? ', ' + dLong(r.last_move_date) : '')));
      top.append(a, b); it.append(top);
      const d = el('div', 'body'); const p = el('div'); p.append(el('b', null, r.last_decision + ' · ' + dLong(r.last_decision_date) + '. '), T(r.headline)); d.append(p, srcLine(r.source, r.url));
      if (r.pending) { const w = el('div', 'pending'); w.append(T('New decision published ' + dLong(r.pending.date) + ', not yet reflected above: '), link(r.pending.url, 'read the statement')); d.prepend(w); }
      d.append(el('span', 'rsrc', r.auto && r.checked ? 'Checked automatically ' + sgt(r.checked) : 'Entered by hand' + (reviewed('policy') ? ', last reviewed ' + dLong(reviewed('policy')) : '')));
      it.append(d); box.append(it);
    }
  })();


  // ================= Fed odds (futures-implied) =================
  const FO = D.fed_odds;
  const rng = (lo) => lo.toFixed(2) + '–' + (lo + 0.25).toFixed(2) + '%';
  const oddsBar = (m) => {
    const w = el('div', 'odds');
    const bar = el('div', 'odds-bar');
    [['p_cut', 'cut', 'Cut'], ['p_hold', 'hold', 'Hold'], ['p_hike', 'hike', 'Hike']].forEach(([k, c, l]) => { if (m[k] > 0) { const s2 = el('span', c); s2.style.width = m[k] + '%'; s2.title = l + ' ' + m[k] + '%'; bar.append(s2); } });
    const lg = el('div', 'odds-lg');
    [['p_hike', 'hike', 'Hike'], ['p_hold', 'hold', 'Hold'], ['p_cut', 'cut', 'Cut']].forEach(([k, c, l]) => { const s2 = el('span', c); s2.append(el('i'), T(l + ' '), el('b', null, Math.round(m[k]) + '%')); lg.append(s2); });
    w.append(bar, lg); return w;
  };
  const fedHead = (box) => {
    const m = FO.meetings[0];
    const h = el('div', 'fed-h'); h.append(el('b', null, 'FOMC ' + dLong(m.date)), el('small', null, 'Now ' + rng(FO.lower) + ' · implied after meeting ' + m.implied.toFixed(2) + '%'));
    box.append(h, oddsBar(m));
    const top = m.probs.slice().sort((a, b) => b.p - a.p)[0];
    box.append(el('p', 'k', 'Most likely: ' + rng(top.lower) + ' (' + Math.round(top.p) + '%). Futures as of ' + dLong(FO.asof) + ', checked ' + sgt(FO.run_at) + '.'));
  };
  if (FO && FO.meetings && FO.meetings.length) {
    fedHead($('ov-fed')); fedHead($('fed-next'));
    { const g = el('div', 'fed-mini'); g.append(el('span', null, 'Meeting'), el('span', null, 'Most likely range'), el('span', null, 'Implied'));
      for (const m of FO.meetings.slice(0, 4)) { const tp = m.probs.slice().sort((a, b) => b.p - a.p)[0]; g.append(el('span', null, dShort(m.date) + ' ' + m.date.slice(2, 4)), el('span', null, rng(tp.lower) + ' · ' + Math.round(tp.p) + '%'), el('span', null, m.implied.toFixed(2) + '%')); }
      $('ov-fed').append(g); }
    const t = $('fed-table'); t.createCaption().textContent = 'vs today, bp';
    const hr = t.createTHead().insertRow(); ['Meeting', 'Implied', 'Change', 'Most likely range'].forEach((x) => hr.append(el('th', null, x)));
    const tb = t.createTBody();
    for (const m of FO.meetings) {
      const tr = tb.insertRow();
      tr.insertCell().append(T(dShort(m.date) + ' ' + m.date.slice(2, 4)));
      tr.insertCell().textContent = m.implied.toFixed(2) + '%';
      const c = tr.insertCell(); c.textContent = (m.cum_bp > 0 ? '+' : '') + Math.round(m.cum_bp); shade(c, m.cum_bp, 75);
      const top = m.probs.slice().sort((a, b) => b.p - a.p)[0]; tr.insertCell().textContent = rng(top.lower) + ' · ' + Math.round(top.p) + '%';
    }
    const H = (FO.hist || []).map((x) => ({ date: x[0], hike: x[2], hold: x[3], cut: x[4], next: x[1] }));
    const drawFed = () => lineChart($('fed-chart'), { data: H, x: (r) => ms(r.date), yfmt: (v2) => Math.round(v2) + '%',
      series: [{ k: 'hike', label: 'Hike', color: 'var(--ok)' }, { k: 'hold', label: 'Hold', color: 'var(--ref)' }, { k: 'cut', label: 'Cut', color: 'var(--bad)' }] });
    redraws.push([$('fed-chart'), drawFed]);
    $('fed-src').textContent = 'Each line is the odds for whichever FOMC meeting came next on that day. Method: CME FedWatch-style, from 30-day Fed funds futures prices (' + (FO.contracts || []).length + ' contracts, via Yahoo Finance), the New York Fed\'s effective fed funds rate (' + FO.effr.toFixed(2) + '% on ' + dLong(FO.effr_date) + ') and the Fed\'s meeting calendar. Market pricing, not a forecast; may differ slightly from CME\'s own figures.';
  } else { $('ov-fed').append(el('p', 'k', 'Fed futures odds unavailable right now.')); $('fed-card').hidden = true; }


  // ================= US macro =================
  const MAC = rows('macro').sort((a, b) => a.order - b.order);
  const mfmt = (r, v) => !isnum(v) ? '—' : r.unit === 'k' ? (v > 0 ? '+' : '') + Math.round(v) + 'k' : v.toFixed(1) + '%';
  const mchg = (r, a, b) => { if (!isnum(a) || !isnum(b)) return null; return r.unit === 'k' ? Math.round(a - b) : Math.round((a - b) * 10) / 10; };
  const mchgTxt = (r, c) => c === null ? '—' : (c > 0 ? '+' : c < 0 ? '−' : '±') + (r.unit === 'k' ? Math.abs(c) + 'k' : Math.abs(c).toFixed(1) + 'pt');
  const mon = (iso) => fmt(iso, { month: 'short', year: '2-digit' });
  // what each reading means for the Fed: dir = +1 if a higher reading pushes rates up; thr = change treated as "little change"
  const MINFO = {
    unrate: { full: 'Unemployment Rate', dir: -1, thr: 0.05, what: 'Share of people who want a job but can\'t find one.', why: 'Rising unemployment means a cooling economy, giving the Fed room to cut; falling unemployment points to a hot job market and higher rates.' },
    nfp: { full: 'Nonfarm Payrolls (NFP)', dir: 1, thr: 25, what: 'Jobs added or lost in the month, excluding farm workers (whose hiring is seasonal and noisy). Released the first Friday of each month.', why: 'Strong hiring keeps wages and spending up, so the Fed leans to higher rates; weak or negative numbers point to cuts.' },
    cpi: { full: 'Consumer Price Index (CPI)', dir: 1, thr: 0.05, what: 'How much a basket of everyday goods and services costs versus a year ago: the headline inflation rate.', why: 'Inflation above the Fed\'s 2% goal pushes it to raise or hold rates; falling inflation makes room for cuts.' },
    core_cpi: { full: 'Core CPI', dir: 1, thr: 0.05, what: 'CPI without food and energy. "Core" strips out these volatile prices to show the underlying trend.', why: 'The Fed watches core more than headline because it is stickier: rising core inflation is a strong signal for higher rates.' },
    core_pce: { full: 'Core PCE Inflation', dir: 1, thr: 0.05, what: 'Personal Consumption Expenditures price index, excluding food and energy. A broader inflation measure from the Commerce Department (BEA).', why: 'This is the Fed\'s official 2% target measure, so it matters most for rate decisions: higher means more hikes.' },
    wages: { full: 'Wage Growth', dir: 1, thr: 0.05, what: 'Average hourly earnings of private-sector workers versus a year ago.', why: 'Fast pay rises feed into prices (especially services), so higher wage growth pushes the Fed towards higher rates.' },
  };
  const msig = (r) => { const m = MINFO[r.key] || { dir: 1, thr: 0 }; const c = mchg(r, r.latest, r.prev); if (c === null) return 0; const x = m.dir * c; return x > m.thr ? 1 : x < -m.thr ? -1 : 0; };
  const SIG = { 1: ['hawk', 'Points to higher rates'], 0: ['flat', 'Little change'], '-1': ['dove', 'Points to lower rates'] };
  const legend = () => { const l = el('div', 'sig-lg'); l.append(T('Colour = what the latest change means for Fed rates: '));
    [[1, 'higher rates (hawkish)'], [-1, 'lower rates (dovish)'], [0, 'little change']].forEach(([k, t]) => { const x = el('span', SIG[k][0]); x.append(el('i'), T(t)); l.append(x); });
    l.append(T(' This differs from the green-is-up colours used elsewhere.')); return l; };
  if (MAC.length) {
    for (const r of MAC) {
      const k = el('div', 'kpi sigk ' + SIG[msig(r)][0]); const c = mchg(r, r.latest, r.prev);
      k.append(el('small', null, r.name + ' · ' + mon(r.period)), el('b', null, mfmt(r, r.latest)), el('em', null, mchgTxt(r, c) + ' vs ' + mon(r.prev_period)));
      tip(k, (MINFO[r.key] || {}).what || r.note);
      $('ov-macro').append(k);
    }
    $('ov-macro').after(legend());
    $('ov-macro-asof').textContent = 'Latest released month for each; tap Details for what each one means. Source: FRED (BLS, BEA); checked ' + sgt(D.macro.updated) + '.';
    $('macro-list').before(legend());
    for (const r of MAC) {
      const m = MINFO[r.key] || {}; const sg = msig(r);
      const it = el('div', 'mac-it'); const c1 = mchg(r, r.latest, r.prev), c12 = mchg(r, r.latest, r.year_ago);
      const top = el('div', 'item-top'); const a = el('div'); a.append(el('h3', null, m.full || r.name), el('small', null, r.note));
      const b = el('div', 'val'); b.append(el('b', SIG[sg][0] + '-t', mfmt(r, r.latest)), el('small', null, mon(r.period) + (r.stale ? ' · stale' : '')));
      top.append(a, b); it.append(top);
      if (m.what) { const ex = el('div', 'mac-ex'); ex.append(el('p', null, m.what)); const w = el('p'); w.append(el('b', null, 'Rates: '), T(m.why)); ex.append(w); it.append(ex); }
      const st = el('div', 'chips');
      st.append(el('span', 'pill sig ' + SIG[sg][0], SIG[sg][1]));
      st.append(el('span', 'pill', 'Prior ' + mfmt(r, r.prev) + ' (' + mon(r.prev_period) + ') · ' + mchgTxt(r, c1)));
      if (r.unit !== 'k') st.append(el('span', 'pill', mchgTxt(r, c12) + ' vs year ago'));
      it.append(st);
      const ch = el('div', 'chart mini'); it.append(ch);
      const data = r.hist.map((x) => ({ date: x[0], v: x[1] }));
      const col = sg > 0 ? 'var(--bad)' : sg < 0 ? 'var(--ok)' : 'var(--ref)';
      const draw = () => lineChart(ch, { data, x: (q) => ms(q.date), yfmt: (v2) => r.unit === 'k' ? Math.round(v2) + 'k' : v2.toFixed(1) + '%', series: [{ k: 'v', label: m.full || r.name, color: col }], height: 130 });
      redraws.push([ch, draw]);
      const src = el('span', 'rsrc'); src.append(T('Source: '), link(r.url, 'FRED ' + r.series)); it.append(src);
      $('macro-list').append(it);
    }
    $('macro-src').textContent = 'Each figure is the latest month released; charts show 3 years, coloured by the latest reading\'s signal. The signal compares the latest month with the one before; it is a guide, not a forecast, and the Fed weighs many data. Checked automatically ' + sgt(D.macro.updated) + '.';
  } else { $('ov-macro').append(el('p', 'k', 'Indicators unavailable right now.')); $('macro-card').hidden = true; }

  // ================= INCOME: news =================
  (() => {
    if (D.headlines && D.headlines.updated) $('rn-dates').textContent = 'Searched ' + sgt(D.headlines.updated) + ' (every ~2 hours). ';
    const topics = [['bonds', 'Bond Markets'], ['credit', 'Credit Markets'], ['cb_fed', 'Federal Reserve'], ['cb_ecb', 'European Central Bank'], ['cb_boe', 'Bank of England'], ['cb_boj', 'Bank of Japan'],
      ['cb_pboc', "People's Bank of China"], ['cb_rbi', 'Reserve Bank of India'], ['cb_bok', 'Bank of Korea'], ['cb_mas', 'Monetary Authority of Singapore']];
    for (const [k, l] of topics) {
      const c = el('article', 'card ncard'); c.append(el('h3', null, l)); c.append(headlineList(NEWS[k] || (k === 'bonds' ? NEWS.rates : []), 4)); $('rn-cards').append(c);
    }
  })();

  // ================= OVERVIEW =================
  $('ov-dates').replaceChildren(T('Index closes to '), el('b', null, latest ? dDay(latest) : '—'), T(' · credit spreads as of '), el('b', null, spAsof ? dDay(spAsof) : '—'));
  returnTable($('ov-eq'), IDX, { groups: GROUPS, compact: true, onRow: (r) => { nav('equities/global'); GL.open(r.key); } });
  (() => {
    const box = $('ov-themes'); const s = THM.filter((r) => isnum(r.ret['1w'])).sort((a, b) => b.ret['1w'] - a.ret['1w']);
    if (!s.length) { box.textContent = 'Theme data not available yet.'; return; }
    const col = (title, list) => { const d = el('div'); d.append(el('h3', null, title)); list.forEach((r) => { const m = el('div', 'mv'); m.append(el('span', null, r.name), el('b', r.ret['1w'] > 0 ? 'pos' : 'neg', pct(r.ret['1w']))); m.addEventListener('click', () => { nav('equities/themes'); openTheme(r.key); }); d.append(m); }); return d; };
    box.append(col('Best', s.slice(0, 5)), col('Worst', s.slice(-5).reverse()));
  })();
  (() => {
    const box = $('ov-rates'); const yk = Object.fromEntries(Y.map((r) => [r.key, r])); const pk = Object.fromEntries(rows('policy').map((r) => [r.key, r]));
    const k = (label, val, chg, t) => { const d = el('div', 'kpi'); d.append(el('small', null, label)); const b = el('b', null, val); d.append(b); if (chg != null) d.append(el('em', chg > 0 ? 'pos' : chg < 0 ? 'neg' : '', sbp(chg) + ' 1W')); tip(d, t); box.append(d); };
    for (const [key, l] of [['ust10', 'US 10Y'], ['ust2', 'US 2Y'], ['eu10', 'Euro AAA 10Y'], ['gilt10', 'UK 10Y'], ['jgb10', 'Japan 10Y']]) { const r = yk[key]; if (r) k(l, pc(r.yld), bpc(r.yld, r.base_1w), r.source + ', as of ' + dLong(r.as_of)); }
    for (const [key, l] of [['fed', 'Fed Funds'], ['ecb', 'ECB Deposit'], ['boe', 'BoE Bank Rate'], ['boj', 'BoJ Policy Rate']]) { const r = pk[key]; if (r) k(l, r.rate, null, r.source); }
  })();
  (() => {
    const ul = $('ov-moves');
    const big = IDX.map((r) => [r, r.key]).concat(THM.map((r) => [r, 'th_' + r.key]))
      .filter(([r]) => Math.abs(r.ret['1d'] || 0) >= 1 || Math.abs(r.ret['1w'] || 0) >= 2)
      .sort((a, b) => Math.abs(b[0].ret['1d'] || 0) - Math.abs(a[0].ret['1d'] || 0)).slice(0, 8);
    if (!big.length) ul.append(el('li', 'src', 'Nothing moved 1% on the day or 2% on the week.'));
    for (const [r, nk] of big) {
      const li = el('li'); const top = el('div', 'mv-top'); top.append(el('strong', null, r.name));
      if (nk.startsWith('th_')) top.append(el('span', 'tag', 'Theme'));
      top.append(pill('1D', r.ret['1d']), pill('1W', r.ret['1w'])); li.append(top);
      const [items] = newsFor(nk); const hl = headlineList(items, 2); hl.style.marginTop = '6px'; li.append(hl); ul.append(li);
    }
  })();

  // ================= footer + start =================
  const f = $('foot');
  f.append(el('p', null, 'Data refreshes automatically every 30 to 120 minutes; index and theme prices load live (delayed up to 15 min) each time the page opens. Sources: Yahoo Finance, Eastmoney/Tencent (CSI 300), FRED (St. Louis Fed: Treasury yields, ICE BofA and Moody\'s series), ECB Data Portal, Bank of England, Japan Ministry of Finance, and Google News limited to established news organisations. Fed, ECB, BoE, PBoC and RBI policy rates are read from official sources; the other policy rows and the calendar are entered by hand from central bank websites, with dates.'));
  f.append(el('p', null, 'For information only, not investment advice. Figures may be delayed or revised by their sources.'));
  nav(location.hash.slice(1), { keepScroll: true });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(redrawVisible, 200); });
})();
